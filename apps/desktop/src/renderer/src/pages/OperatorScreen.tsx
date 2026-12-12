import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  CalendarClock,
  CloudOff,
  LogOut,
  MonitorPlay,
  Radio,
  RefreshCw,
  Swords,
  Trophy,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { MatchStatus } from '@karate/core';
import type { ScoreboardNextUp } from '@karate/scoreboard';
import type { DeviceSession } from '../lib/session';
import { eventForMatch, type DevicePack, type MatchOverride, type OperatorMatch } from '../lib/pack';
import { MatchControl } from '../components/MatchControl';
import { CompletedMatch } from '../components/CompletedMatch';
import { Brand, Button, DisciplinePill, SectionLabel, StatusPill, Toast, type ToastTone } from '../components/ui';

interface OperatorScreenProps {
  session: DeviceSession;
  pack: DevicePack | null;
  matches: OperatorMatch[];
  online: boolean;
  queueCount: number;
  lastSync: string | null;
  refreshing: boolean;
  syncError: string | null;
  onRefresh: () => void;
  onUnpair: () => void;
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
}

type Filter = 'all' | 'mine' | 'done';

interface SavedResultNotice {
  matchId: string;
  matchNo: number;
  name: string;
  contingent: string | null;
  side: 'aka' | 'ao';
}

const TERMINAL: MatchStatus[] = ['completed', 'walkover'];

export function OperatorScreen({
  session,
  pack,
  matches,
  online,
  queueCount,
  lastSync,
  refreshing,
  syncError,
  onRefresh,
  onUnpair,
  onQueueState,
  onQueueResult,
  onRecordResult,
  onSaved,
}: OperatorScreenProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('mine');
  const [eventFilter, setEventFilter] = useState<string>('all');
  const [displayOpen, setDisplayOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: ToastTone } | null>(null);
  const [savedResult, setSavedResult] = useState<SavedResultNotice | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const notify = (message: string, tone: ToastTone = 'info') => {
    setToast({ message, tone });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  };

  const ownQueue = useMemo(
    () =>
      matches
        .filter(
          (match) =>
            match.tatami === session.device.tatami &&
            !TERMINAL.includes(match.status) &&
            match.status !== 'empty' &&
            match.a &&
            match.b,
        )
        .sort(
          (left, right) =>
            (left.orderNo ?? 9999) - (right.orderNo ?? 9999) || left.matchNo - right.matchNo,
        ),
    [matches, session.device.tatami],
  );

  useEffect(() => {
    void window.tatamiDesktop?.displayStatus().then((status) => setDisplayOpen(status.open));
    const unsubscribe = window.tatamiDesktop?.onDisplayClosed(() => setDisplayOpen(false));
    return () => unsubscribe?.();
  }, []);

  useEffect(() => {
    if (selectedId && matches.some((match) => match.id === selectedId)) return;
    const candidate = ownQueue[0] ?? null;
    setSelectedId(candidate?.id ?? null);
  }, [matches, selectedId, ownQueue]);

  const selected = matches.find((match) => match.id === selectedId) ?? null;
  const selectedEvent = selected ? eventForMatch(pack, selected) : null;

  const ownCount = matches.filter((match) => match.tatami === session.device.tatami).length;
  const doneCount = matches.filter((match) => TERMINAL.includes(match.status)).length;
  const liveCount = matches.filter((match) => match.status === 'live').length;
  const events = useMemo(() => {
    const seen = new Map<string, string>();
    for (const match of matches) seen.set(match.eventId, match.eventName);
    return [...seen.entries()];
  }, [matches]);

  const visibleMatches = useMemo(() => {
    let list = matches;
    if (filter === 'mine') list = list.filter((match) => match.tatami === session.device.tatami);
    if (filter === 'done') list = list.filter((match) => TERMINAL.includes(match.status));
    if (eventFilter !== 'all') list = list.filter((match) => match.eventId === eventFilter);
    if (filter === 'done') {
      list = [...list].sort((left, right) =>
        (right.completedAt ?? '').localeCompare(left.completedAt ?? ''),
      );
    }
    return list;
  }, [matches, filter, eventFilter, session.device.tatami]);

  const nextUp: ScoreboardNextUp | null = useMemo(() => {
    if (!selected) return null;
    const next =
      ownQueue.find(
        (match) =>
          match.id !== selected.id &&
          (selected.orderNo == null || (match.orderNo ?? 0) > selected.orderNo),
      ) ?? ownQueue.find((match) => match.id !== selected.id);
    if (!next?.a || !next.b) return null;
    return {
      eventName: next.eventName,
      roundLabel: next.label,
      a: next.a.name,
      b: next.b.name,
    };
  }, [ownQueue, selected]);

  const selectMatch = (match: OperatorMatch) => {
    if (match.tatami !== session.device.tatami) {
      notify(
        `M${match.matchNo} berada di ${
          match.tatami ? `Tatami ${match.tatami}` : 'tatami yang belum ditentukan'
        }. Perangkat ini hanya mengoperasikan Tatami ${session.device.tatami}.`,
        'error',
      );
      return;
    }
    const head = ownQueue[0];
    if (head && head.id !== match.id && match.status !== 'live' && !TERMINAL.includes(match.status)) {
      notify(
        `Selesaikan M${head.matchNo} (${head.eventName}) terlebih dahulu. Pertandingan harus mengikuti urutan tatami.`,
        'error',
      );
      return;
    }
    if (savedResult && savedResult.matchId !== match.id) setSavedResult(null);
    setSelectedId(match.id);
  };

  const openDisplay = async () => {
    if (!window.tatamiDesktop) {
      notify('Tampilan layar hanya tersedia di aplikasi desktop.', 'info');
      return;
    }
    try {
      const status = await window.tatamiDesktop.openDisplay();
      setDisplayOpen(status.open);
      notify(
        status.secondary
          ? 'Papan skor dibuka di layar kedua.'
          : 'Papan skor dibuka. Sambungkan layar kedua untuk mode penuh.',
        'success',
      );
    } catch {
      notify('Gagal membuka tampilan layar.', 'error');
    }
  };

  const closeDisplay = async () => {
    await window.tatamiDesktop?.closeDisplay();
    setDisplayOpen(false);
  };

  const rememberSavedResult = (matchId: string, override: MatchOverride) => {
    const match = matches.find((item) => item.id === matchId);
    if (!match) return;
    const winner = override.winnerSide === 'aka' ? match.a : match.b;
    if (!winner) return;
    setSavedResult({
      matchId,
      matchNo: match.matchNo,
      name: winner.name,
      contingent: winner.contingent || null,
      side: override.winnerSide,
    });
    setSelectedId(matchId);
  };

  const recordResult: OperatorScreenProps['onRecordResult'] = (matchId, override) => {
    onRecordResult(matchId, override);
    rememberSavedResult(matchId, override);
  };

  const queueResult: OperatorScreenProps['onQueueResult'] = (matchId, payload, override) => {
    onQueueResult(matchId, payload, override);
    rememberSavedResult(matchId, override);
  };

  const lastSyncLabel = lastSync
    ? new Date(lastSync).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    : '—';

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-[#070c17] text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(ellipse at 12% 0%, rgba(220,38,38,0.09), transparent 34%), radial-gradient(ellipse at 88% 0%, rgba(37,99,235,0.1), transparent 34%)',
        }}
      />
      <header className="relative z-10 flex h-[64px] shrink-0 items-center justify-between gap-4 border-b border-white/10 bg-[#0a1120]/90 px-5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-4">
          <Brand compact dark />
          <div className="h-8 w-px bg-white/10" />
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold leading-tight text-white">
              {session.competition.name}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-white/40">
              <Radio className="size-3" />
              {deviceLabel(session)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={clsx(
              'hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] ring-1 sm:inline-flex',
              online
                ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/25'
                : 'bg-amber-400/10 text-amber-300 ring-amber-400/25',
            )}
          >
            {online ? <Wifi className="size-3" /> : <WifiOff className="size-3" />}
            {online ? 'Tersambung' : 'Offline'}
          </span>
          {queueCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-amber-300 ring-1 ring-amber-400/25">
              <CloudOff className="size-3" />
              {queueCount} antrean
            </span>
          ) : null}
          <Button
            variant={displayOpen ? 'primary' : 'outline'}
            size="sm"
            onClick={() => void (displayOpen ? closeDisplay() : openDisplay())}
            title={displayOpen ? 'Tutup layar penonton' : 'Buka layar penonton'}
            className={
              displayOpen
                ? 'bg-amber-400 text-amber-950 hover:bg-amber-300'
                : 'border-white/15 bg-white/[0.06] text-white/80 hover:border-white/25 hover:bg-white/10'
            }
          >
            <MonitorPlay className="size-3.5" />
            {displayOpen ? 'Layar aktif' : 'Tampilan'}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onRefresh}
            title="Muat ulang data turnamen"
            aria-label="Muat ulang data turnamen"
            className="text-white/60 hover:bg-white/10 hover:text-white"
          >
            <RefreshCw className={clsx('size-4', refreshing && 'animate-spin')} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onUnpair}
            title="Putuskan perangkat"
            aria-label="Putuskan perangkat"
            className="text-white/60 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="size-4" />
          </Button>
        </div>
      </header>

      {!online || syncError ? (
        <div className="relative z-10 flex shrink-0 items-center gap-2 border-b border-amber-400/20 bg-amber-400/[0.08] px-5 py-2 text-[12px] text-amber-200">
          <CloudOff className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">
            {syncError ?? 'Mode offline — penilaian tetap berjalan dan akan disinkronkan otomatis.'}
          </span>
          {queueCount > 0 ? (
            <span className="font-semibold">{queueCount} hasil menunggu</span>
          ) : null}
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-md px-2 py-0.5 font-semibold underline decoration-amber-400/60 underline-offset-2 hover:bg-amber-400/10"
          >
            Coba lagi
          </button>
        </div>
      ) : null}

      <div className="relative z-10 flex min-h-0 flex-1">
        <aside className="flex w-[340px] shrink-0 flex-col border-r border-white/10 bg-[#0a1120]/60">
          <div className="border-b border-white/10 px-4 pb-3 pt-4">
            <div className="flex items-center justify-between">
              <div>
                <SectionLabel>Jadwal pertandingan</SectionLabel>
                <p className="mt-1 font-display text-xl font-bold uppercase leading-none text-white">
                  {visibleMatches.length} nomor
                </p>
              </div>
              <div className="flex size-9 items-center justify-center rounded-xl bg-white/[0.06] ring-1 ring-white/10">
                <CalendarClock className="size-4 text-white/50" />
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-1 rounded-lg bg-white/[0.05] p-1">
              {(
                [
                  ['all', `Semua ${matches.length}`],
                  ['mine', `Tatami ${session.device.tatami} ${ownCount}`],
                  ['done', `Selesai ${doneCount}`],
                ] as Array<[Filter, string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={clsx(
                    'rounded-md px-1 py-1.5 text-[10.5px] font-semibold transition',
                    filter === value
                      ? 'bg-white/10 text-white shadow-sm ring-1 ring-white/10'
                      : 'text-white/45 hover:text-white',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              value={eventFilter}
              onChange={(event) => setEventFilter(event.target.value)}
              className="mt-2 w-full rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-2 text-[11.5px] font-medium text-white/70 focus:border-blue-400/60 focus:outline-none"
            >
              <option value="all" className="bg-[#0d1526]">
                Semua nomor pertandingan
              </option>
              {events.map(([id, name]) => (
                <option key={id} value={id} className="bg-[#0d1526]">
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="scrollbar-thin min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2.5 py-3">
            {visibleMatches.length === 0 ? (
              <div className="px-3 py-10 text-center">
                <p className="text-[12px] font-semibold text-white/60">Tidak ada pertandingan</p>
                <p className="mt-1 text-[11px] leading-relaxed text-white/35">
                  Ubah filter, atau minta admin menerbitkan bagan dan menjadwalkan tatami ini.
                </p>
              </div>
            ) : (
              visibleMatches.map((match) => (
                <MatchCard
                  key={match.id}
                  match={match}
                  active={match.id === selectedId}
                  onClick={() => selectMatch(match)}
                />
              ))
            )}
          </div>

          <div className="border-t border-white/10 px-4 py-2.5">
            <div className="flex items-center justify-between text-[10px] text-white/35">
              <span>{liveCount} berjalan</span>
              <span>{doneCount} selesai</span>
            </div>
          </div>
        </aside>

        <main className="scrollbar-thin min-w-0 flex-1 overflow-y-auto p-5">
          {savedResult ? (
            <div className="mb-4 flex animate-fade items-center gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.08] px-4 py-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/25">
                <Trophy className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-emerald-300/80">
                  Hasil M{savedResult.matchNo} tersimpan
                </p>
                <p className="mt-0.5 truncate font-display text-lg font-bold uppercase leading-tight text-white">
                  Pemenang: {savedResult.name}
                </p>
                <p className="truncate text-[10px] uppercase tracking-[0.1em] text-white/40">
                  {savedResult.side === 'aka' ? 'AKA' : 'AO'}
                  {savedResult.contingent ? ` · ${savedResult.contingent}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSavedResult(null)}
                className="shrink-0 rounded-lg px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white/45 transition hover:bg-white/10 hover:text-white"
              >
                Tutup
              </button>
            </div>
          ) : null}
          {!pack ? (
            <LoadingPanel
              refreshing={refreshing}
              syncError={syncError}
              onRefresh={onRefresh}
              onUnpair={onUnpair}
            />
          ) : selected ? (
            selected.status === 'completed' || selected.status === 'walkover' ? (
              <CompletedMatch
                match={selected}
                event={selectedEvent}
                session={session}
                nextUp={nextUp}
                displayOpen={displayOpen}
                onOpenDisplay={() => void openDisplay()}
                onRefresh={onRefresh}
                onNext={() => {
                  setSavedResult(null);
                  setSelectedId(null);
                  onRefresh();
                }}
              />
            ) : (
              <MatchControl
                key={selected.id}
                match={selected}
                event={selectedEvent}
                session={session}
                nextUp={nextUp}
                online={online}
                onQueueState={onQueueState}
                onQueueResult={queueResult}
                onRecordResult={recordResult}
                onSaved={onSaved}
                notify={notify}
                displayOpen={displayOpen}
                onOpenDisplay={() => void openDisplay()}
              />
            )
          ) : (
            <WelcomePanel
              matches={matches}
              session={session}
              onSelect={(id) => {
                const match = matches.find((item) => item.id === id);
                if (match) selectMatch(match);
              }}
              onRefresh={onRefresh}
              refreshing={refreshing}
            />
          )}
        </main>
      </div>

      <footer className="relative z-10 flex h-8 shrink-0 items-center justify-between border-t border-white/10 bg-[#0a1120] px-5 text-[10px] text-white/35">
        <span className="flex items-center gap-1.5">
          <span className={clsx('size-1.5 rounded-full', online ? 'bg-emerald-500' : 'bg-amber-500')} />
          Terakhir sinkron {lastSyncLabel}
        </span>
        <span className="uppercase tracking-[0.12em]">
          Tatami Arena · {session.device.name} · v0.1
        </span>
      </footer>

      {toast ? <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} /> : null}
    </div>
  );
}

function deviceLabel(session: DeviceSession): string {
  const name = session.device.name.trim();
  return name.toLowerCase().includes(`tatami ${session.device.tatami}`)
    ? name
    : `${name} · Tatami ${session.device.tatami}`;
}

function MatchCard({
  match,
  active,
  onClick,
}: {
  match: OperatorMatch;
  active: boolean;
  onClick: () => void;
}) {
  const akaWins = Boolean(match.winner && match.a && match.winner.entryId === match.a.entryId);
  const aoWins = Boolean(match.winner && match.b && match.winner.entryId === match.b.entryId);
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'w-full rounded-xl border px-3 py-2.5 text-left transition',
        active
          ? 'border-amber-300/40 bg-white/[0.07] shadow-[0_10px_30px_-24px_rgba(0,0,0,0.9)] ring-1 ring-amber-300/20'
          : 'border-transparent bg-white/[0.025] hover:border-white/10 hover:bg-white/[0.05]',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-display text-[11px] font-bold uppercase tracking-[0.1em] text-white/40">
          M{match.matchNo} · {match.label}
        </span>
        <StatusPill status={match.status} />
      </div>
      <div className="mt-1 flex items-center gap-1.5">
        <DisciplinePill discipline={match.discipline} className="scale-90 origin-left" />
        <p className="min-w-0 flex-1 truncate text-[10px] font-semibold uppercase tracking-[0.08em] text-white/35">
          {match.eventName}
        </p>
      </div>
      <div className="mt-1.5 space-y-0.5">
        <p
          className={clsx(
            'flex items-center gap-1.5 truncate text-[12.5px]',
            akaWins ? 'font-bold text-white' : 'text-white/75',
          )}
        >
          <span className="size-1.5 shrink-0 rounded-full bg-aka" />
          {match.a?.name ?? 'Menunggu'}
        </p>
        <p
          className={clsx(
            'flex items-center gap-1.5 truncate text-[12.5px]',
            aoWins ? 'font-bold text-white' : 'text-white/75',
          )}
        >
          <span className="size-1.5 shrink-0 rounded-full bg-ao" />
          {match.b?.name ?? 'Menunggu'}
        </p>
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-white/35">
        <span>{match.tatami ? `Tatami ${match.tatami}` : 'Belum dijadwalkan'}</span>
        {match.status === 'live' ? (
          <span className="font-bold uppercase tracking-[0.12em] text-red-400">Live</span>
        ) : match.status === 'completed' || match.status === 'walkover' ? (
          <span className="font-semibold tabular-nums text-white/50">
            {match.scoreA ?? 0} — {match.scoreB ?? 0}
          </span>
        ) : match.orderNo != null ? (
          <span>Urutan {match.orderNo}</span>
        ) : null}
      </div>
    </button>
  );
}

function LoadingPanel({
  refreshing,
  syncError,
  onRefresh,
  onUnpair,
}: {
  refreshing: boolean;
  syncError: string | null;
  onRefresh: () => void;
  onUnpair: () => void;
}) {
  return (
    <div className="grid h-full min-h-[420px] place-items-center">
      <div className="max-w-sm text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-white/[0.06] ring-1 ring-white/10">
          <RefreshCw className={clsx('size-6 text-white/40', refreshing && 'animate-spin')} />
        </div>
        <h2 className="mt-4 font-display text-2xl font-bold uppercase text-white">
          {refreshing ? 'Menyiapkan tatami' : 'Data belum tersedia'}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-white/45">
          {syncError ??
            'Mengunduh bagan dan jadwal terbaru dari server turnamen. Data akan tersimpan untuk mode offline.'}
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Button
            variant="gold"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <RefreshCw className={clsx('size-4', refreshing && 'animate-spin')} />
            Coba lagi
          </Button>
          <Button
            variant="ghost"
            onClick={onUnpair}
            className="text-white/50 hover:bg-white/10 hover:text-white"
          >
            Putuskan
          </Button>
        </div>
      </div>
    </div>
  );
}

function WelcomePanel({
  matches,
  session,
  onSelect,
  onRefresh,
  refreshing,
}: {
  matches: OperatorMatch[];
  session: DeviceSession;
  onSelect: (id: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const live = matches.filter((match) => match.status === 'live');
  const ready = matches.filter((match) => match.status === 'ready' || match.status === 'pending');
  const completed = matches.filter((match) => TERMINAL.includes(match.status));
  const suggestions = [...live, ...ready].slice(0, 5);

  return (
    <div className="mx-auto max-w-3xl animate-fade">
      <div className="op-card relative overflow-hidden p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-aka/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 size-56 rounded-full bg-ao/10 blur-3xl"
        />
        <div className="relative flex items-start gap-5">
          <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/[0.07] text-amber-300 shadow-lg ring-1 ring-white/10">
            <Swords className="size-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-white/40">
              Tatami {session.device.tatami}
            </p>
            <h1 className="mt-1 font-display text-[2.2rem] font-bold uppercase leading-none text-white">
              Pilih pertandingan
            </h1>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-white/45">
              Pilih nomor dari daftar jadwal di kiri untuk mulai menilai. Pertandingan yang
              berjalan otomatis dipilih saat aplikasi dibuka.
            </p>
          </div>
        </div>

        <div className="relative mt-6 grid grid-cols-3 gap-2">
          {[
            ['Total', matches.length, 'text-white'],
            ['Berjalan', live.length, 'text-red-400'],
            ['Selesai', completed.length, 'text-emerald-300'],
          ].map(([label, value, tone]) => (
            <div key={String(label)} className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
              <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/35">{label}</p>
              <p className={clsx('mt-0.5 font-display text-2xl font-bold leading-none', tone)}>
                {value}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between px-1">
        <SectionLabel>Saran berikutnya</SectionLabel>
        <Button
          variant="ghost"
          size="sm"
          onClick={onRefresh}
          className="text-white/50 hover:bg-white/10 hover:text-white"
        >
          <RefreshCw className={clsx('size-3.5', refreshing && 'animate-spin')} />
          Segarkan
        </Button>
      </div>

      <div className="mt-2 space-y-2">
        {suggestions.length === 0 ? (
          <div className="op-card px-5 py-8 text-center">
            <Trophy className="mx-auto size-7 text-amber-400" />
            <p className="mt-2 text-sm font-semibold text-white">Belum ada pertandingan siap</p>
            <p className="mt-1 text-[12px] leading-relaxed text-white/40">
              Minta admin menerbitkan bagan dan menetapkan peserta. Setelah itu jadwal akan muncul
              di sini secara otomatis.
            </p>
          </div>
        ) : (
          suggestions.map((match) => (
            <button
              key={match.id}
              type="button"
              onClick={() => onSelect(match.id)}
              className="op-card flex w-full items-center gap-4 px-4 py-3 text-left transition hover:-translate-y-0.5 hover:border-white/20"
            >
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/[0.06] font-display text-sm font-bold text-white/60">
                M{match.matchNo}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <DisciplinePill discipline={match.discipline} />
                  <p className="truncate text-[11px] font-semibold uppercase tracking-[0.08em] text-white/35">
                    {match.eventName}
                  </p>
                </div>
                <p className="mt-1 truncate text-[13px] font-medium text-white/70">
                  <span className="font-semibold text-red-400">{match.a?.name ?? 'Menunggu'}</span>
                  <span className="px-1.5 text-white/20">vs</span>
                  <span className="font-semibold text-blue-400">{match.b?.name ?? 'Menunggu'}</span>
                </p>
              </div>
              <StatusPill status={match.status} />
            </button>
          ))
        )}
      </div>
    </div>
  );
}
