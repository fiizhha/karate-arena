import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  CloudOff,
  MonitorPlay,
  Radio,
  Save,
  Sparkles,
  TimerReset,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  addKumiteScore,
  addVideoReview,
  adjustKumiteClock,
  calculateKumiteWinner,
  createKataState,
  createKumiteState,
  endKumite,
  pauseKumite,
  removeKumiteScore,
  resetKumiteTimer,
  setKataJudgeScore,
  setKataJudges,
  setKataMode,
  setKataVotes,
  setKataWinner,
  setKumiteDuration,
  setKumiteWinner,
  setSenshu,
  startKumite,
  syncKumiteClock,
  toKataResult,
  toKumiteResult,
  togglePenalty,
  type KataMode,
  type KataState,
  type KumiteState,
} from '@karate/core';
import type { ScoreboardNextUp } from '@karate/scoreboard';
import {
  ApiError,
  cancelMatch,
  startMatch,
  submitLiveState,
  submitResult,
} from '../lib/api';
import { publishScoreboard } from '../lib/display';
import type { DeviceSession } from '../lib/session';
import type { MatchOverride, OperatorMatch, PackEvent } from '../lib/pack';
import type { DesktopPrefs } from '../lib/prefs';
import { unlockAudio } from '../lib/sound';
import {
  kataScoreboardData,
  kumiteScoreboardData,
  type DisplayContext,
} from '../lib/scoreboard-data';
import { Button, DisciplinePill, StatusPill, type ToastTone } from './ui';
import { KataControl } from './KataControl';
import { KumiteControl } from './KumiteControl';

export interface MatchControlProps {
  match: OperatorMatch;
  event: PackEvent | null;
  session: DeviceSession;
  nextUp: ScoreboardNextUp | null;
  online: boolean;
  displayOpen: boolean;
  prefs: DesktopPrefs;
  onOpenDisplay: () => void;
  onQueueState: (
    matchId: string,
    payload: { result?: unknown; scoreA?: number | null; scoreB?: number | null },
  ) => void;
  onQueueResult: (
    matchId: string,
    payload: {
      winner: 'aka' | 'ao';
      scoreA?: number | null;
      scoreB?: number | null;
      result?: unknown;
    },
    override: MatchOverride,
  ) => void;
  onRecordResult: (matchId: string, override: MatchOverride) => void;
  onStarted: () => void;
  onSaved: () => void;
  notify: (message: string, tone?: ToastTone) => void;
}

function hydrateKumite(match: OperatorMatch): KumiteState {
  const base = createKumiteState(match.id, match.durationSec);
  const raw = match.result as (Partial<KumiteState> & { kind?: string }) | null;
  if (!raw || raw.kind !== 'kumite' || !raw.aka || !raw.ao) return base;
  const merged: KumiteState = {
    ...base,
    ...raw,
    kind: 'kumite',
    matchId: match.id,
    durationMs: raw.durationMs ?? base.durationMs,
    aka: { ...base.aka, ...raw.aka, penalties: raw.aka.penalties ?? [] },
    ao: { ...base.ao, ...raw.ao, penalties: raw.ao.penalties ?? [] },
  };
  if (merged.running) {
    const synced = syncKumiteClock(merged);
    const ended = synced.status === 'ended';
    return {
      ...synced,
      running: false,
      startedAt: null,
      status: ended ? 'ended' : 'paused',
      // If the clock ran out while the app was closed, pick up the winner the
      // rules already determine so the operator can save the result directly.
      winner:
        ended && synced.winner !== 'aka' && synced.winner !== 'ao'
          ? calculateKumiteWinner(synced)
          : synced.winner,
    };
  }
  return merged;
}

function hydrateKata(match: OperatorMatch, defaultMode: KataMode): KataState {
  const base = createKataState(match.id, defaultMode, match.judgesCount);
  const raw = match.result as (Partial<KataState> & { kind?: string }) | null;
  if (!raw || raw.kind !== 'kata' || !raw.aka || !raw.ao) return base;
  return {
    ...base,
    ...raw,
    kind: 'kata',
    matchId: match.id,
    mode: (raw.mode as KataMode | undefined) ?? defaultMode,
    judgesCount: raw.judgesCount ?? match.judgesCount,
    aka: { ...base.aka, ...raw.aka, scores: raw.aka.scores ?? base.aka.scores },
    ao: { ...base.ao, ...raw.ao, scores: raw.ao.scores ?? base.ao.scores },
  };
}

export function MatchControl({
  match,
  event,
  session,
  nextUp,
  online,
  displayOpen,
  prefs,
  onOpenDisplay,
  onQueueState,
  onQueueResult,
  onRecordResult,
  onStarted,
  onSaved,
  notify,
}: MatchControlProps) {
  const [kumite, setKumite] = useState<KumiteState | null>(() =>
    match.discipline === 'kumite' ? hydrateKumite(match) : null,
  );
  const [kata, setKata] = useState<KataState | null>(() =>
    match.discipline === 'kata' ? hydrateKata(match, prefs.kataMode) : null,
  );
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [activating, setActivating] = useState(false);

  const kumiteRef = useRef(kumite);
  const kataRef = useRef(kata);
  kumiteRef.current = kumite;
  kataRef.current = kata;

  const syncTimer = useRef<number | undefined>(undefined);
  const lastSyncAt = useRef(0);
  const pendingSync = useRef(false);
  const offlineRef = useRef(!online);

  useEffect(() => {
    offlineRef.current = !online;
  }, [online]);

  useEffect(() => {
    const onOnline = () => {
      offlineRef.current = false;
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  const ctx: DisplayContext = useMemo(
    () => ({ session, match, event, nextUp }),
    [session, match, event, nextUp],
  );

  useEffect(() => {
    if (kumite) publishScoreboard(kumiteScoreboardData(kumite, ctx), !kumite.running);
    else if (kata) publishScoreboard(kataScoreboardData(kata, ctx), true);
  }, [kumite, kata, ctx]);

  useEffect(() => {
    if (!kata || match.result || kata.status !== 'idle' || kata.mode === prefs.kataMode) return;
    setKata(setKataMode(kata, prefs.kataMode));
  }, [kata, match.result, prefs.kataMode]);

  useEffect(() => {
    if (!kumite?.running) return;
    const id = window.setInterval(() => {
      setKumite((previous) => {
        if (!previous?.running) return previous;
        return syncKumiteClock(previous);
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [kumite?.running]);

  const payloadFor = useCallback((state: KumiteState | KataState) => {
    if (state.kind === 'kumite') {
      return { result: state, scoreA: state.aka.score, scoreB: state.ao.score };
    }
    return {
      result: state,
      scoreA: state.mode === 'flag' ? state.aka.votes : Math.round(state.aka.total),
      scoreB: state.mode === 'flag' ? state.ao.votes : Math.round(state.ao.total),
    };
  }, []);

  const pushState = useCallback(
    (next: KumiteState | KataState, immediate = false) => {
      const payload = payloadFor(next);
      if (offlineRef.current || !navigator.onLine) {
        onQueueState(match.id, payload);
        return;
      }
      const send = () => {
        pendingSync.current = false;
        void submitLiveState(session.token, match.id, payload).catch((error: unknown) => {
          if (error instanceof ApiError && error.offline) {
            offlineRef.current = true;
            pendingSync.current = true;
            onQueueState(match.id, payload);
          }
        });
      };
      window.clearTimeout(syncTimer.current);
      const elapsed = Date.now() - lastSyncAt.current;
      if (immediate || elapsed >= 1200) {
        lastSyncAt.current = Date.now();
        send();
      } else {
        pendingSync.current = true;
        syncTimer.current = window.setTimeout(
          () => {
            lastSyncAt.current = Date.now();
            send();
          },
          1200 - elapsed,
        );
      }
    },
    [match.id, onQueueState, payloadFor, session.token],
  );

  useEffect(() => {
    if (!kumite?.running) return;
    const id = window.setInterval(() => {
      const current = kumiteRef.current;
      if (current) pushState(current, true);
    }, 10_000);
    return () => window.clearInterval(id);
  }, [kumite?.running, pushState]);

  // When a match is made live from the queue (for example through
  // "Pertandingan berikutnya"), publish its opening state so both boards show
  // the athletes and the discipline's starting score without waiting for the
  // first point or clock tick.
  const publishedOpening = useRef(false);
  useEffect(() => {
    if (publishedOpening.current || !online || match.status !== 'live' || match.result) return;
    const state = kumite ?? kata;
    if (!state) return;
    publishedOpening.current = true;
    void submitLiveState(session.token, match.id, payloadFor(state)).catch(() => undefined);
  }, [kata, kumite, match.id, match.result, match.status, online, payloadFor, session.token]);

  useEffect(
    () => () => {
      window.clearTimeout(syncTimer.current);
      if (!pendingSync.current) return;
      const state = kumiteRef.current ?? kataRef.current;
      if (!state) return;
      const payload = payloadFor(state);
      void submitLiveState(session.token, match.id, payload).catch((error: unknown) => {
        if (error instanceof ApiError && error.offline) onQueueState(match.id, payload);
      });
    },
    [match.id, onQueueState, payloadFor, session.token],
  );

  const updateKumite = (next: KumiteState, immediate = false) => {
    setKumite(next);
    pushState(next, immediate);
  };

  const updateKata = (next: KataState, immediate = false) => {
    setKata(next);
    pushState(next, immediate);
  };

  /**
   * Timer/duration changes before the match starts are local setup only.
   * Sending them to /state would stamp a start time on a match the operator
   * has not begun yet. Once the match is running, paused, or ended, every
   * clock change has to reach the API and the public scoreboard.
   */
  const updateKumiteSetup = (next: KumiteState) => {
    setKumite(next);
    if (kumite?.status !== 'idle' || next.status !== 'idle') {
      pushState(next, true);
    }
  };

  const updateKataSetup = (next: KataState) => {
    setKata(next);
    if (kata?.status !== 'idle' || next.status !== 'idle') {
      pushState(next, true);
    }
  };

  const beginMatch = () => {
    if (!kumite) return;
    unlockAudio();
    updateKumite(startKumite(kumite), true);
    if (online) {
      void startMatch(session.token, match.id).catch((error: unknown) => {
        if (error instanceof ApiError && error.offline) {
          notify('Mode offline — pertandingan tetap berjalan di perangkat ini.', 'info');
        }
      });
    }
  };

  /**
   * Publish the selected match to the live page before the clock starts. The
   * kata board has no clock, so without this step a kata match would remain
   * "ready" on the server until the first score was entered.
   */
  const activateMatch = async () => {
    if (activating || match.status === 'live') return;
    if (!online) {
      notify(
        'Mode offline — pertandingan tampil di layar ini, tetapi halaman live menunggu koneksi.',
        'info',
      );
      return;
    }
    setActivating(true);
    try {
      await startMatch(session.token, match.id);
      // Publish the opening state right away so the public board shows the
      // athletes, discipline, and (for kumite) the full clock before the first
      // point or the first tick.
      if (kata) {
        const next = kata.status === 'idle' ? { ...kata, status: 'scoring' as const } : kata;
        setKata(next);
        void submitLiveState(session.token, match.id, payloadFor(next)).catch(() => undefined);
      } else if (kumite) {
        void submitLiveState(session.token, match.id, payloadFor(kumite)).catch(() => undefined);
      }
      notify(`M${match.matchNo} disiarkan ke halaman live.`, 'success');
      onStarted();
    } catch (error) {
      notify(
        error instanceof ApiError ? error.message : 'Gagal menampilkan pertandingan di halaman live.',
        'error',
      );
    } finally {
      setActivating(false);
    }
  };

  const saveKumite = async () => {
    if (!kumite) return;
    const winner = kumite.winner;
    if (winner !== 'aka' && winner !== 'ao') {
      notify('Tentukan pemenang AKA atau AO sebelum menyimpan hasil.', 'error');
      return;
    }
    const result = { ...toKumiteResult(kumite), winner };
    const payload = {
      winner,
      scoreA: kumite.aka.score,
      scoreB: kumite.ao.score,
      result,
    };
    const override: MatchOverride = {
      winnerSide: winner,
      scoreA: kumite.aka.score,
      scoreB: kumite.ao.score,
      result,
      at: Date.now(),
    };
    setSaving(true);
    try {
      await submitResult(session.token, match.id, payload);
      const ended: KumiteState = {
        ...kumite,
        winner,
        status: 'ended',
        running: false,
        startedAt: null,
      };
      setKumite(ended);
      publishScoreboard(kumiteScoreboardData(ended, ctx), true);
      onRecordResult(match.id, override);
      onSaved();
      notify(`Hasil M${match.matchNo} tersimpan dan bagan diperbarui.`, 'success');
    } catch (error) {
      if (error instanceof ApiError && error.offline) {
        onQueueResult(match.id, payload, override);
        notify(
          'Offline — hasil disimpan di perangkat dan akan dikirim otomatis saat tersambung.',
          'info',
        );
      } else {
        notify(error instanceof ApiError ? error.message : 'Gagal menyimpan hasil.', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const saveKata = async () => {
    if (!kata) return;
    const winner = kata.winner;
    if (winner !== 'aka' && winner !== 'ao') {
      notify('Tentukan pemenang AKA atau AO sebelum menyimpan hasil.', 'error');
      return;
    }
    const result = { ...toKataResult(kata), winner };
    const scoreA = kata.mode === 'flag' ? kata.aka.votes : Math.round(kata.aka.total);
    const scoreB = kata.mode === 'flag' ? kata.ao.votes : Math.round(kata.ao.total);
    const payload = { winner, scoreA, scoreB, result };
    const override: MatchOverride = {
      winnerSide: winner,
      scoreA,
      scoreB,
      result,
      at: Date.now(),
    };
    setSaving(true);
    try {
      await submitResult(session.token, match.id, payload);
      const ended: KataState = { ...kata, winner, status: 'ended' };
      setKata(ended);
      publishScoreboard(kataScoreboardData(ended, ctx), true);
      onRecordResult(match.id, override);
      onSaved();
      notify(`Nilai M${match.matchNo} tersimpan dan bagan diperbarui.`, 'success');
    } catch (error) {
      if (error instanceof ApiError && error.offline) {
        onQueueResult(match.id, payload, override);
        notify(
          'Offline — hasil disimpan di perangkat dan akan dikirim otomatis saat tersambung.',
          'info',
        );
      } else {
        notify(error instanceof ApiError ? error.message : 'Gagal menyimpan hasil.', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const resetLocal = () => {
    if (kumite) {
      setKumite(createKumiteState(match.id, match.durationSec));
      return;
    }
    if (kata) {
      setKata(createKataState(match.id, prefs.kataMode, match.judgesCount));
    }
  };

  const cancelCurrentMatch = async () => {
    if (cancelling) return;
    if (!window.confirm('Batalkan pertandingan ini? Skor dan timer akan dikosongkan, dan match kembali ke antrean tatami.')) {
      return;
    }
    if (!online) {
      notify('Batalkan pertandingan membutuhkan koneksi ke server. Periksa jaringan terlebih dahulu.', 'error');
      return;
    }
    setCancelling(true);
    window.clearTimeout(syncTimer.current);
    pendingSync.current = false;
    try {
      await cancelMatch(session.token, match.id);
      resetLocal();
      onSaved();
      notify(`M${match.matchNo} dibatalkan dan dikembalikan ke antrean.`, 'success');
    } catch (error) {
      notify(error instanceof ApiError ? error.message : 'Gagal membatalkan pertandingan.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl animate-fade">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <DisciplinePill discipline={match.discipline} />
            <StatusPill status={match.status} />
            <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
              M{match.matchNo} · {match.label}
            </span>
            {match.isBronze ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-amber-700 ring-1 ring-amber-200">
                <Trophy className="size-2.5" /> Juara 3
              </span>
            ) : null}
          </div>
          <h1 className="mt-1.5 font-display text-[2rem] font-bold uppercase leading-none tracking-tight text-ink">
            {match.eventName}
          </h1>
          <p className="mt-1 text-[12px] text-slate-500">
            {match.a?.contingent || 'AKA'} vs {match.b?.contingent || 'AO'}
            {match.tatami ? ` · Tatami ${match.tatami}` : ' · Belum dijadwalkan'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-700 ring-1 ring-emerald-200">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            Tatami {session.device.tatami}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={onOpenDisplay}
            className="bg-white"
          >
            <MonitorPlay className="size-3.5" />
            {displayOpen ? 'Layar aktif' : 'Buka layar'}
          </Button>
        </div>
      </div>

      {match.status !== 'live' ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700 ring-1 ring-amber-200">
            <Radio className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700">
              Belum disiarkan
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-amber-900/75">
              Pertandingan ini belum tampil di halaman live. Siarkan sekarang agar penonton
              langsung melihat nomor ini — timer tidak ikut berjalan.
            </p>
          </div>
          <Button
            variant="gold"
            size="sm"
            onClick={() => void activateMatch()}
            disabled={activating || !online}
            title={online ? 'Tampilkan pertandingan di halaman live' : 'Butuh koneksi ke server'}
          >
            <Radio className="size-3.5" />
            {activating ? 'Menyiarkan…' : 'Mulai & tampilkan'}
          </Button>
        </div>
      ) : null}

      {kumite ? (
        <KumiteControl
          match={match}
          state={kumite}
          soundsEnabled={prefs.kumiteSounds}
          onScore={(side, points) => updateKumite(addKumiteScore(kumite, side, points))}
          onRemoveScore={(side) => updateKumite(removeKumiteScore(kumite, side))}
          onPenalty={(side, type) => {
            const next = togglePenalty(kumite, side, type);
            // Adding a disqualification ends the match and removing it reopens
            // play, so both transitions must reach the live board immediately.
            updateKumite(next, next.status === 'ended' || kumite.status === 'ended');
          }}
          onSenshu={(side) => updateKumite(setSenshu(kumite, side))}
          onVideoReview={(side) => updateKumite(addVideoReview(kumite, side))}
          onToggleTimer={() => {
            if (kumite.status === 'ended') return;
            if (kumite.running) updateKumite(pauseKumite(kumite), true);
            else if (kumite.status === 'idle') beginMatch();
            else updateKumite(startKumite(kumite), true);
          }}
          onResetTimer={() => updateKumiteSetup(resetKumiteTimer(kumite))}
          onAdjust={(delta) => updateKumiteSetup(adjustKumiteClock(kumite, delta))}
          onDuration={(seconds) => updateKumiteSetup(setKumiteDuration(kumite, seconds))}
          onEnd={() => updateKumite(endKumite(kumite), true)}
          onWinner={(winner) => updateKumite(setKumiteWinner(kumite, winner), true)}
        />
      ) : kata ? (
        <KataControl
          match={match}
          state={kata}
          onJudgeScore={(side, index, technical, athletic) =>
            updateKata(setKataJudgeScore(kata, side, index, technical, athletic))
          }
          onVotes={(side, votes) => updateKata(setKataVotes(kata, side, votes))}
          onJudges={(count) => updateKataSetup(setKataJudges(kata, count))}
          onWinner={(winner) => updateKata(setKataWinner(kata, winner), true)}
        />
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3">
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <Sparkles className="size-3.5 text-gold" />
          {online ? (
            <span>Perubahan skor dikirim langsung ke halaman live.</span>
          ) : (
            <span className="flex items-center gap-1.5 text-amber-700">
              <CloudOff className="size-3.5" /> Offline — penilaian tetap tersimpan lokal.
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void cancelCurrentMatch()}
            disabled={cancelling || saving}
            className="text-red-600 hover:bg-red-50 hover:text-red-700"
            title="Batalkan pertandingan dan kembalikan ke antrean"
          >
            <XCircle className="size-3.5" />
            {cancelling ? 'Membatalkan...' : 'Batalkan'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (kumite) {
                setKumite(createKumiteState(match.id, match.durationSec));
              } else if (kata) {
                setKata(createKataState(match.id, prefs.kataMode, match.judgesCount));
              }
            }}
            title="Kosongkan penilaian lokal"
            className="text-slate-500 hover:bg-paper-deep hover:text-ink"
          >
            <TimerReset className="size-3.5" />
            Bersihkan
          </Button>
          <Button
            variant="gold"
            onClick={() => void (kumite ? saveKumite() : saveKata())}
            disabled={saving || !(kumite ? kumite.winner : kata?.winner)}
          >
            <Save className="size-4" />
            {saving ? 'Menyimpan…' : 'Simpan hasil'}
          </Button>
        </div>
      </div>

      <p className="mt-3 text-center text-[10px] uppercase tracking-[0.16em] text-slate-400">
        {kumite
          ? 'Skor otomatis menjadi senshu untuk poin pertama · Tekan penalti yang aktif untuk menghapusnya'
          : 'Nilai teknik dan atletik dibulatkan ke satu desimal · Pemenang dihitung otomatis'}
      </p>
    </div>
  );
}
