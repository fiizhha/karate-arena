import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  CloudOff,
  MonitorPlay,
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

function hydrateKata(match: OperatorMatch): KataState {
  const base = createKataState(match.id, match.kataMode, match.judgesCount);
  const raw = match.result as (Partial<KataState> & { kind?: string }) | null;
  if (!raw || raw.kind !== 'kata' || !raw.aka || !raw.ao) return base;
  return {
    ...base,
    ...raw,
    kind: 'kata',
    matchId: match.id,
    mode: (raw.mode as KataMode | undefined) ?? match.kataMode,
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
  onOpenDisplay,
  onQueueState,
  onQueueResult,
  onRecordResult,
  onSaved,
  notify,
}: MatchControlProps) {
  const [kumite, setKumite] = useState<KumiteState | null>(() =>
    match.discipline === 'kumite' ? hydrateKumite(match) : null,
  );
  const [kata, setKata] = useState<KataState | null>(() =>
    match.discipline === 'kata' ? hydrateKata(match) : null,
  );
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);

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
    updateKumite(startKumite(kumite), true);
    if (online) {
      void startMatch(session.token, match.id).catch((error: unknown) => {
        if (error instanceof ApiError && error.offline) {
          notify('Mode offline — pertandingan tetap berjalan di perangkat ini.', 'info');
        }
      });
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
      setKata(createKataState(match.id, match.kataMode, match.judgesCount));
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
            <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-white/35">
              M{match.matchNo} · {match.label}
            </span>
            {match.isBronze ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-amber-300 ring-1 ring-amber-400/25">
                <Trophy className="size-2.5" /> Juara 3
              </span>
            ) : null}
          </div>
          <h1 className="mt-1.5 font-display text-[2rem] font-bold uppercase leading-none tracking-tight text-white">
            {match.eventName}
          </h1>
          <p className="mt-1 text-[12px] text-white/40">
            {match.a?.contingent || 'AKA'} vs {match.b?.contingent || 'AO'}
            {match.tatami ? ` · Tatami ${match.tatami}` : ' · Belum dijadwalkan'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-300 ring-1 ring-emerald-400/25">
            <span className="size-1.5 rounded-full bg-emerald-400" />
            Tatami {session.device.tatami}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={onOpenDisplay}
            className="border-white/15 bg-white/[0.06] text-white/80 hover:border-white/25 hover:bg-white/10"
          >
            <MonitorPlay className="size-3.5" />
            {displayOpen ? 'Layar aktif' : 'Buka layar'}
          </Button>
        </div>
      </div>

      {kumite ? (
        <KumiteControl
          match={match}
          state={kumite}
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
          onMode={(mode) => updateKataSetup(setKataMode(kata, mode))}
          onJudges={(count) => updateKataSetup(setKataJudges(kata, count))}
          onWinner={(winner) => updateKata(setKataWinner(kata, winner), true)}
        />
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
        <div className="flex items-center gap-2 text-[11px] text-white/40">
          <Sparkles className="size-3.5 text-amber-400" />
          {online ? (
            <span>Perubahan skor dikirim langsung ke halaman live.</span>
          ) : (
            <span className="flex items-center gap-1.5 text-amber-300">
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
            className="text-red-400 hover:bg-red-500/10 hover:text-red-300"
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
                setKata(createKataState(match.id, match.kataMode, match.judgesCount));
              }
            }}
            title="Kosongkan penilaian lokal"
            className="text-white/50 hover:bg-white/10 hover:text-white"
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

      <p className="mt-3 text-center text-[10px] uppercase tracking-[0.16em] text-white/25">
        {kumite
          ? 'Skor otomatis menjadi senshu untuk poin pertama · Tekan penalti yang aktif untuk menghapusnya'
          : 'Nilai teknik dan atletik dibulatkan ke satu desimal · Pemenang dihitung otomatis'}
      </p>
    </div>
  );
}
