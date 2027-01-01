import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  CalendarClock,
  Check,
  CloudOff,
  Flag,
  LayoutGrid,
  LogOut,
  Medal,
  MonitorPlay,
  Moon,
  Radio,
  RefreshCw,
  Scale,
  Settings,
  Sun,
  Swords,
  Trophy,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { MatchStatus } from '@karate/core';
import type { ScoreboardNextUp } from '@karate/scoreboard';
import type { DeviceSession } from '../lib/session';
import { startMatch } from '../lib/api';
import { eventForMatch, type DevicePack, type MatchOverride, type OperatorMatch } from '../lib/pack';
import type { DesktopPrefs } from '../lib/prefs';
import { playAtoshiCue, playTimeUpCue, unlockAudio } from '../lib/sound';
import { MatchControl } from '../components/MatchControl';
import { CompletedMatch } from '../components/CompletedMatch';
import { ReadonlyBracket } from '../components/ReadonlyBracket';
import { ReadonlyMedals } from '../components/ReadonlyMedals';
import { ReadonlySchedule } from '../components/ReadonlySchedule';
import {
  Brand,
  Button,
  DisciplinePill,
  ReadOnlyBadge,
  SectionLabel,
  StatusPill,
  Toast,
  type ToastTone,
} from '../components/ui';

type OperatorView = 'operator' | 'bracket' | 'schedule' | 'medals';

const VIEWS: Array<{ value: OperatorView; label: string; icon: typeof Swords; readonly: boolean }> = [
  { value: 'operator', label: 'Operator', icon: Swords, readonly: false },
  { value: 'bracket', label: 'Bagan', icon: LayoutGrid, readonly: true },
  { value: 'schedule', label: 'Jadwal', icon: CalendarClock, readonly: true },
  { value: 'medals', label: 'Medali', icon: Medal, readonly: true },
];

interface OperatorScreenProps {
  session: DeviceSession;
  pack: DevicePack | null;
  matches: OperatorMatch[];
  /** All published matches, including byes and waiting slots, for read-only views. */
  allMatches: OperatorMatch[];
  online: boolean;
  queueCount: number;
  lastSync: string | null;
  refreshing: boolean;
  syncError: string | null;
  prefs: DesktopPrefs;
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
  onSavePrefs: (prefs: DesktopPrefs) => void;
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
  allMatches,
  online,
  queueCount,
  lastSync,
  refreshing,
  syncError,
  prefs,
  onRefresh,
  onUnpair,
  onQueueState,
  onQueueResult,
  onRecordResult,
  onSavePrefs,
  onSaved,
}: OperatorScreenProps) {
  const [view, setView] = useState<OperatorView>('operator');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('mine');
  const [eventFilter, setEventFilter] = useState<string>('all');
  const [displayOpen, setDisplayOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<DesktopPrefs>(prefs);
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

  const openSettings = () => {
    setSettingsDraft(prefs);
    setSettingsOpen(true);
  };

  const saveSettings = () => {
    onSavePrefs(settingsDraft);
    setSettingsOpen(false);
    notify('Pengaturan operator disimpan untuk perangkat ini.', 'success');
  };

  const toggleTheme = () => {
    const theme = prefs.theme === 'dark' ? 'light' : 'dark';
    onSavePrefs({ ...prefs, theme });
    notify(theme === 'dark' ? 'Mode gelap aktif.' : 'Mode terang aktif.', 'info');
  };

  const broadcastMatch = async (match: OperatorMatch) => {
    if (match.status === 'live') return;
    if (!online) {
      notify(
        'Mode offline — pertandingan tampil di layar ini, tetapi halaman live menunggu koneksi.',
        'info',
      );
      return;
    }
    try {
      await startMatch(session.token, match.id);
      notify(`M${match.matchNo} disiarkan ke halaman live.`, 'success');
      onRefresh();
    } catch (error) {
      notify(
        error instanceof Error ? error.message : 'Gagal menampilkan pertandingan di halaman live.',
        'error',
      );
    }
  };

  /**
   * "Pertandingan berikutnya" both selects the next queue entry and publishes
   * it immediately, so the public live page never waits for a kata score or a
   * kumite clock to reveal the match.
   */
  const advanceToNext = () => {
    setSavedResult(null);
    const next = ownQueue[0] ?? null;
    if (!next) {
      setSelectedId(null);
      onRefresh();
      return;
    }
    setSelectedId(next.id);
    onRefresh();
    void broadcastMatch(next);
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
    <div className="relative flex h-dvh flex-col overflow-hidden bg-paper text-ink">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(ellipse at 12% 0%, rgba(217,58,43,0.06), transparent 30%), radial-gradient(ellipse at 88% 0%, rgba(45,85,200,0.07), transparent 32%)',
        }}
      />
      <header className="relative z-10 flex h-[64px] shrink-0 items-center justify-between gap-4 border-b border-ink bg-ink px-5 text-white">
        <div className="flex min-w-0 items-center gap-4">
          <Brand compact dark />
          <div className="h-8 w-px bg-white/15" />
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold leading-tight text-white">
              {session.competition.name}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-white/45">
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
            variant="outline"
            size="sm"
            onClick={() => void (displayOpen ? closeDisplay() : openDisplay())}
            title={displayOpen ? 'Tutup layar penonton' : 'Buka layar penonton'}
            className={
              displayOpen
                ? 'border-amber-300 bg-amber-400 text-amber-950 hover:bg-amber-300'
                : 'border-white/15 bg-white/[0.06] text-white/80 hover:border-white/25 hover:bg-white/10'
            }
          >
            <MonitorPlay className="size-3.5" />
            {displayOpen ? 'Layar aktif' : 'Tampilan'}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            title={prefs.theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
            aria-label={prefs.theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
            className="text-white/60 hover:bg-white/10 hover:text-white"
          >
            {prefs.theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={openSettings}
            title="Pengaturan operator"
            aria-label="Pengaturan operator"
            className="text-white/60 hover:bg-white/10 hover:text-white"
          >
            <Settings className="size-4" />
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
        <div className="relative z-10 flex shrink-0 items-center gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2 text-[12px] text-amber-800">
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
            className="rounded-md px-2 py-0.5 font-semibold underline decoration-amber-400/60 underline-offset-2 hover:bg-amber-100"
          >
            Coba lagi
          </button>
        </div>
      ) : null}

      <nav
        aria-label="Tampilan"
        className="relative z-10 flex h-[46px] shrink-0 items-center justify-between gap-4 border-b border-line bg-white px-5"
      >
        <div
          role="tablist"
          aria-label="Pilih tampilan"
          className="flex h-full items-center gap-0.5"
        >
          {VIEWS.map((item) => {
            const Icon = item.icon;
            const active = view === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                id={`op-tab-${item.value}`}
                aria-selected={active}
                aria-controls={`op-panel-${item.value}`}
                onClick={() => setView(item.value)}
                className={clsx(
                  'relative inline-flex h-full items-center gap-1.5 px-3 text-[11px] font-bold uppercase tracking-[0.1em] transition',
                  active ? 'text-ink' : 'text-slate-500 hover:text-ink',
                )}
              >
                <Icon className={clsx('size-3.5', active && 'text-aka')} />
                {item.label}
                {active ? (
                  <span className="absolute inset-x-2.5 bottom-0 h-[2px] rounded-full bg-aka" />
                ) : null}
              </button>
            );
          })}
        </div>
        {view !== 'operator' ? (
          <p className="flex items-center gap-2 text-[10.5px] text-slate-500">
            <ReadOnlyBadge />
            <span className="hidden lg:inline">
              Tampilan hanya baca — perubahan data dilakukan di web.
            </span>
          </p>
        ) : (
          <p className="hidden text-[10.5px] text-slate-400 lg:block">
            Tatami {session.device.tatami} · {ownQueue.length} pertandingan menunggu
          </p>
        )}
      </nav>

      <div
        id="op-panel-operator"
        role="tabpanel"
        aria-labelledby="op-tab-operator"
        className="relative z-10 min-h-0 flex-1"
        style={{ display: view === 'operator' ? 'flex' : 'none' }}
      >
        <aside className="flex w-[340px] shrink-0 flex-col border-r border-line bg-white">
          <div className="border-b border-line px-4 pb-3 pt-4">
            <div className="flex items-center justify-between">
              <div>
                <SectionLabel>Jadwal pertandingan</SectionLabel>
                <p className="mt-1 font-display text-xl font-bold uppercase leading-none text-ink">
                  {visibleMatches.length} nomor
                </p>
              </div>
              <div className="flex size-9 items-center justify-center rounded-lg bg-paper-deep ring-1 ring-line">
                <CalendarClock className="size-4 text-slate-500" />
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-1 rounded-lg bg-paper-deep p-1">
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
                      ? 'bg-white text-ink shadow-sm ring-1 ring-line'
                      : 'text-slate-500 hover:text-ink',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              value={eventFilter}
              onChange={(event) => setEventFilter(event.target.value)}
              className="mt-2 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-[11.5px] font-medium text-slate-600 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10"
            >
              <option value="all">Semua nomor pertandingan</option>
              {events.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="scrollbar-thin min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2.5 py-3">
            {visibleMatches.length === 0 ? (
              <div className="px-3 py-10 text-center">
                <p className="text-[12px] font-semibold text-slate-600">Tidak ada pertandingan</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  Ubah filter, atau minta admin menerbitkan bagan dan menjadwalkan tatami ini.
                </p>
              </div>
            ) : (
              visibleMatches.map((match) => (
                <MatchCard
                  key={match.id}
                  match={match}
                  active={match.id === selectedId}
                  head={ownQueue[0]?.id === match.id}
                  onClick={() => selectMatch(match)}
                />
              ))
            )}
          </div>

          <div className="border-t border-line px-4 py-2.5">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>{liveCount} berjalan</span>
              <span>{doneCount} selesai</span>
            </div>
          </div>
        </aside>

        <main className="scrollbar-thin min-w-0 flex-1 overflow-y-auto p-5">
          {savedResult ? (
            <div className="mb-4 flex animate-fade items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200">
                <Trophy className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-emerald-700">
                  Hasil M{savedResult.matchNo} tersimpan
                </p>
                <p className="mt-0.5 truncate font-display text-lg font-bold uppercase leading-tight text-ink">
                  Pemenang: {savedResult.name}
                </p>
                <p className="truncate text-[10px] uppercase tracking-[0.1em] text-slate-500">
                  {savedResult.side === 'aka' ? 'AKA' : 'AO'}
                  {savedResult.contingent ? ` · ${savedResult.contingent}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSavedResult(null)}
                className="shrink-0 rounded-lg px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-500 transition hover:bg-emerald-100 hover:text-emerald-800"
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
                onNext={advanceToNext}
              />
            ) : (
              <MatchControl
                key={selected.id}
                match={selected}
                event={selectedEvent}
                session={session}
                nextUp={nextUp}
                online={online}
                prefs={prefs}
                onQueueState={onQueueState}
                onQueueResult={queueResult}
                onRecordResult={recordResult}
                onStarted={onRefresh}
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

      <div
        id="op-panel-bracket"
        role="tabpanel"
        aria-labelledby="op-tab-bracket"
        className="scrollbar-thin relative z-10 min-h-0 flex-1 overflow-y-auto"
        style={{ display: view === 'bracket' ? 'block' : 'none' }}
      >
        <ReadonlyBracket pack={pack} matches={allMatches} />
      </div>

      <div
        id="op-panel-schedule"
        role="tabpanel"
        aria-labelledby="op-tab-schedule"
        className="scrollbar-thin relative z-10 min-h-0 flex-1 overflow-y-auto"
        style={{ display: view === 'schedule' ? 'block' : 'none' }}
      >
        <ReadonlySchedule pack={pack} matches={allMatches} />
      </div>

      <div
        id="op-panel-medals"
        role="tabpanel"
        aria-labelledby="op-tab-medals"
        className="scrollbar-thin relative z-10 min-h-0 flex-1 overflow-y-auto"
        style={{ display: view === 'medals' ? 'block' : 'none' }}
      >
        <ReadonlyMedals pack={pack} />
      </div>

      <footer className="relative z-10 flex h-8 shrink-0 items-center justify-between border-t border-line bg-white px-5 text-[10px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className={clsx('size-1.5 rounded-full', online ? 'bg-emerald-500' : 'bg-amber-500')} />
          Terakhir sinkron {lastSyncLabel}
        </span>
        <span className="uppercase tracking-[0.12em]">
          Tatami Arena · {session.device.name} · v0.2.0
        </span>
      </footer>

      {settingsOpen ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-5">
          <button
            type="button"
            aria-label="Tutup pengaturan"
            className="absolute inset-0 bg-ink/45 backdrop-blur-sm"
            onClick={() => setSettingsOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            className="animate-pop relative w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-white shadow-2xl"
          >
            <div className="flex items-start gap-3 border-b border-line px-5 py-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200">
                <Settings className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="settings-title" className="font-display text-xl font-bold uppercase leading-none text-ink">
                  Pengaturan operator
                </h2>
                <p className="mt-1 text-[11px] text-slate-500">
                  Berlaku untuk perangkat ini dan dipakai pada pertandingan berikutnya.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Tutup"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-paper-deep hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-5 px-5 py-5">
              <section>
                <div className="flex items-center gap-2">
                  {settingsDraft.theme === 'dark' ? (
                    <Moon className="size-4 text-gold" />
                  ) : (
                    <Sun className="size-4 text-gold" />
                  )}
                  <SectionLabel>Tampilan aplikasi</SectionLabel>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                  Papan skor penonton tetap gelap. Tema ini hanya mengubah tampilan operator
                  dan layar pairing di perangkat ini.
                </p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {(
                    [
                      ['light', 'Terang', 'Latar kertas untuk ruangan terang.', Sun],
                      ['dark', 'Gelap', 'Latar gelap untuk ruangan minim cahaya.', Moon],
                    ] as Array<[DesktopPrefs['theme'], string, string, typeof Sun]>
                  ).map(([value, label, description, Icon]) => {
                    const active = settingsDraft.theme === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setSettingsDraft({ ...settingsDraft, theme: value })}
                        aria-pressed={active}
                        className={clsx(
                          'rounded-xl border p-3 text-left transition',
                          active
                            ? 'border-ink bg-paper-soft ring-1 ring-ink/10'
                            : 'border-line bg-white hover:border-slate-300 hover:bg-paper-soft/60',
                        )}
                      >
                        <span className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 font-display text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
                            <Icon className="size-3.5 text-slate-400" />
                            {label}
                          </span>
                          <span
                            className={clsx(
                              'grid size-4 place-items-center rounded-full ring-1',
                              active
                                ? 'bg-ink text-white ring-ink'
                                : 'bg-white text-transparent ring-line',
                            )}
                          >
                            <Check className="size-2.5" />
                          </span>
                        </span>
                        <span className="mt-1 block text-[10.5px] leading-relaxed text-slate-500">
                          {description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section>
                <div className="flex items-center gap-2">
                  <Scale className="size-4 text-gold" />
                  <SectionLabel>Mode penilaian kata</SectionLabel>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                  Pilih sekali sesuai sistem penilaian yang dipakai di turnamen. Semua
                  pertandingan kata di perangkat ini memakai mode yang sama.
                </p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {(
                    [
                      ['wkf', 'WKF', 'Nilai juri teknik dan atletik, lalu dirata-rata.'],
                      ['flag', 'Bendera', 'Hitung perolehan suara bendera dari para juri.'],
                    ] as Array<[DesktopPrefs['kataMode'], string, string]>
                  ).map(([value, label, description]) => {
                    const active = settingsDraft.kataMode === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setSettingsDraft({ ...settingsDraft, kataMode: value })}
                        aria-pressed={active}
                        className={clsx(
                          'rounded-xl border p-3 text-left transition',
                          active
                            ? 'border-ink bg-paper-soft ring-1 ring-ink/10'
                            : 'border-line bg-white hover:border-slate-300 hover:bg-paper-soft/60',
                        )}
                      >
                        <span className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 font-display text-[13px] font-bold uppercase tracking-[0.08em] text-ink">
                            <Flag className="size-3.5 text-slate-400" />
                            {label}
                          </span>
                          <span
                            className={clsx(
                              'grid size-4 place-items-center rounded-full ring-1',
                              active
                                ? 'bg-ink text-white ring-ink'
                                : 'bg-white text-transparent ring-line',
                            )}
                          >
                            <Check className="size-2.5" />
                          </span>
                        </span>
                        <span className="mt-1 block text-[10.5px] leading-relaxed text-slate-500">
                          {description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-xl border border-line bg-paper-soft/70 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Volume2 className="mt-0.5 size-4 shrink-0 text-gold" />
                    <div>
                      <p className="text-[12px] font-semibold text-ink">Suara kumite</p>
                      <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
                        Bunyi saat sisa 15 detik (atoshi baraku), lalu berbunyi dua kali
                        dengan tempo lebih cepat saat waktu habis.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settingsDraft.kumiteSounds}
                    aria-label="Suara kumite"
                    onClick={() =>
                      setSettingsDraft({
                        ...settingsDraft,
                        kumiteSounds: !settingsDraft.kumiteSounds,
                      })
                    }
                    className={clsx(
                      'relative h-6 w-11 shrink-0 rounded-full transition',
                      settingsDraft.kumiteSounds ? 'bg-emerald-600' : 'bg-slate-300',
                    )}
                  >
                    <span
                      className={clsx(
                        'absolute top-0.5 size-5 rounded-full bg-white shadow transition-all',
                        settingsDraft.kumiteSounds ? 'left-[22px]' : 'left-0.5',
                      )}
                    />
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!settingsDraft.kumiteSounds}
                    onClick={() => {
                      unlockAudio();
                      playAtoshiCue();
                    }}
                  >
                    Tes atoshi
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!settingsDraft.kumiteSounds}
                    onClick={() => {
                      unlockAudio();
                      playTimeUpCue();
                    }}
                  >
                    Tes waktu habis
                  </Button>
                </div>
              </section>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-line bg-paper-soft/60 px-5 py-3">
              <p className="text-[10px] text-slate-400">Tersimpan di perangkat ini.</p>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setSettingsOpen(false)}>
                  Batal
                </Button>
                <Button variant="primary" size="sm" onClick={saveSettings}>
                  <Check className="size-3.5" />
                  Simpan pengaturan
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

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
  head,
  onClick,
}: {
  match: OperatorMatch;
  active: boolean;
  head: boolean;
  onClick: () => void;
}) {
  const akaWins = Boolean(match.winner && match.a && match.winner.entryId === match.a.entryId);
  const aoWins = Boolean(match.winner && match.b && match.winner.entryId === match.b.entryId);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'true' : undefined}
      className={clsx(
        'w-full rounded-xl border px-3 py-2.5 text-left transition',
        active
          ? 'border-amber-300 bg-white shadow-[0_12px_30px_-26px_rgba(15,23,42,0.45)] ring-1 ring-amber-200'
          : 'border-transparent bg-white/55 hover:border-line hover:bg-white',
        head && !active && 'border-line bg-white',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-display text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500">
          M{match.matchNo} · {match.label}
        </span>
        <StatusPill status={match.status} />
      </div>
      <div className="mt-1 flex items-center gap-1.5">
        <DisciplinePill discipline={match.discipline} className="origin-left scale-90" />
        <p className="min-w-0 flex-1 truncate text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
          {match.eventName}
        </p>
      </div>
      <div className="mt-1.5 space-y-0.5">
        <p
          className={clsx(
            'flex items-center gap-1.5 truncate text-[12.5px]',
            akaWins ? 'font-bold text-ink' : 'text-slate-700',
          )}
        >
          <span className="size-1.5 shrink-0 rounded-full bg-aka" />
          {match.a?.name ?? 'Menunggu'}
        </p>
        <p
          className={clsx(
            'flex items-center gap-1.5 truncate text-[12.5px]',
            aoWins ? 'font-bold text-ink' : 'text-slate-700',
          )}
        >
          <span className="size-1.5 shrink-0 rounded-full bg-ao" />
          {match.b?.name ?? 'Menunggu'}
        </p>
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
        <span>{match.tatami ? `Tatami ${match.tatami}` : 'Belum dijadwalkan'}</span>
        {match.status === 'live' ? (
          <span className="font-bold uppercase tracking-[0.12em] text-red-600">Live</span>
        ) : match.status === 'completed' || match.status === 'walkover' ? (
          <span className="font-semibold tabular-nums text-slate-500">
            {match.scoreA ?? 0} — {match.scoreB ?? 0}
          </span>
        ) : head ? (
          <span className="inline-flex items-center gap-1 font-bold uppercase tracking-[0.12em] text-amber-700">
            <span className="size-1.5 rounded-full bg-amber-500" />
            Berikutnya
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
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-white shadow-sm ring-1 ring-line">
          <RefreshCw className={clsx('size-6 text-slate-400', refreshing && 'animate-spin')} />
        </div>
        <h2 className="mt-4 font-display text-2xl font-bold uppercase text-ink">
          {refreshing ? 'Menyiapkan tatami' : 'Data belum tersedia'}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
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
            className="text-slate-500 hover:bg-paper-deep hover:text-ink"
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
          <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-paper-deep text-gold shadow-sm ring-1 ring-line">
            <Swords className="size-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-slate-500">
              Tatami {session.device.tatami}
            </p>
            <h1 className="mt-1 font-display text-[2.2rem] font-bold uppercase leading-none text-ink">
              Pilih pertandingan
            </h1>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-500">
              Pilih nomor dari daftar jadwal di kiri untuk mulai menilai. Pertandingan yang
              berjalan otomatis dipilih saat aplikasi dibuka.
            </p>
          </div>
        </div>

        <div className="relative mt-6 grid grid-cols-3 gap-2">
          {[
            ['Total', matches.length, 'text-ink'],
            ['Berjalan', live.length, 'text-red-600'],
            ['Selesai', completed.length, 'text-emerald-700'],
          ].map(([label, value, tone]) => (
            <div key={String(label)} className="rounded-xl border border-line bg-paper-soft px-3 py-2.5">
              <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">{label}</p>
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
          className="text-slate-500 hover:bg-paper-deep hover:text-ink"
        >
          <RefreshCw className={clsx('size-3.5', refreshing && 'animate-spin')} />
          Segarkan
        </Button>
      </div>

      <div className="mt-2 space-y-2">
        {suggestions.length === 0 ? (
          <div className="op-card px-5 py-8 text-center">
            <Trophy className="mx-auto size-7 text-gold" />
            <p className="mt-2 text-sm font-semibold text-ink">Belum ada pertandingan siap</p>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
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
              className="op-card flex w-full items-center gap-4 px-4 py-3 text-left transition hover:-translate-y-0.5 hover:border-slate-300"
            >
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-paper-deep font-display text-sm font-bold text-slate-600">
                M{match.matchNo}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <DisciplinePill discipline={match.discipline} />
                  <p className="truncate text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                    {match.eventName}
                  </p>
                </div>
                <p className="mt-1 truncate text-[13px] font-medium text-slate-600">
                  <span className="font-semibold text-red-600">{match.a?.name ?? 'Menunggu'}</span>
                  <span className="px-1.5 text-slate-400">vs</span>
                  <span className="font-semibold text-blue-600">{match.b?.name ?? 'Menunggu'}</span>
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
