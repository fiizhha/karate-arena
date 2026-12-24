import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  ArrowLeft,
  CalendarDays,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Clock3,
  LayoutGrid,
  MapPin,
  Medal as MedalIcon,
  Radio,
  Trophy,
  Users,
} from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { formatClock, formatDate, PENALTY_SHORT, type PenaltyType } from '@karate/core';
import { api, formatApiError } from '../../lib/api';
import { useRoom } from '../../lib/socket';
import { eventMeta } from '../../lib/labels';
import type {
  Competition,
  Draw,
  DrawSlot,
  EventSummary,
  MatchRow,
  Medal,
  MedalRow,
  PublicMatch,
  PublicResultRow,
} from '../../lib/types';
import { Brand } from '../../components/Brand';
import { BracketBoard } from '../../components/Bracket';
import { FestivalBoard } from '../../components/FestivalBoard';
import {
  FESTIVAL_STANDINGS_NOTE,
  FestivalMedalList,
  FestivalMedalTable,
} from '../../components/FestivalMedalTable';
import { EventStatusBadge, MatchStatusBadge, MedalBadge } from '../../components/StatusBadge';
import { ThemeToggle } from '../../components/ThemeToggle';
import { Badge, Card, EmptyState, LoadingPanel, Select, buttonClass } from '../../components/ui';

interface PublicCompetitionResponse {
  competition: Competition;
  events: EventSummary[];
  stats: { athletes: number; contingents: number; matches: number; completed: number };
  tatamis: number[];
  medalTable: MedalRow[];
  festivalMedalTable?: MedalRow[];
  results: PublicResultRow[];
}

interface PublicLiveResponse {
  competition: Competition;
  live: PublicMatch[];
  upcoming: PublicMatch[];
  recent: PublicMatch[];
  updatedAt: string;
}

interface PublicScheduleResponse {
  competition: Competition;
  tatamis: Array<{ tatami: number; matches: PublicMatch[] }>;
}

interface PublicResultsResponse {
  competition: Competition;
  events: Array<{
    id: string;
    name: string;
    discipline: 'kata' | 'kumite';
    status: string;
    sortOrder: number;
    format?: 'festival' | 'regular';
    results: Array<{
      eventId: string;
      rank: number;
      medal: Medal | null;
      athleteName: string;
      contingent: string | null;
    }>;
  }>;
  medalTable: MedalRow[];
  festivalMedalTable?: MedalRow[];
}

interface PublicBracketResponse {
  competition: Competition;
  event: EventSummary;
  draw: Draw;
  format?: 'festival' | 'regular';
  slots: DrawSlot[];
  matches: MatchRow[];
  results: Array<{
    rank: number;
    medal: Medal | null;
    entryId: string;
    athleteName: string;
    contingent: string | null;
  }>;
}

type LiveTab = 'live' | 'bagan' | 'jadwal' | 'hasil';
type ScheduleStatusFilter = 'all' | 'done' | 'upcoming';

function isFinishedMatchStatus(status: string): boolean {
  return status === 'completed' || status === 'walkover' || status === 'empty';
}

function matchesScheduleStatusFilter(match: PublicMatch, filter: ScheduleStatusFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'done') return isFinishedMatchStatus(match.status);
  return !isFinishedMatchStatus(match.status);
}

interface ScheduleClassItem {
  eventId: string;
  eventName: string;
  discipline: PublicMatch['discipline'];
  /** Matches currently visible under the status filter. */
  matches: PublicMatch[];
  /** The live match of this class, even when it is hidden by the status filter. */
  liveMatch: PublicMatch | null;
  totalMatches: number;
  remainingMatches: number;
  allFinished: boolean;
}

const TABS: Array<{ value: LiveTab; label: string; icon: typeof Radio }> = [
  { value: 'live', label: 'Live', icon: Radio },
  { value: 'bagan', label: 'Bagan', icon: LayoutGrid },
  { value: 'jadwal', label: 'Jadwal', icon: CalendarClock },
  { value: 'hasil', label: 'Hasil', icon: Trophy },
];

function rankChipClass(index: number): string {
  if (index === 0) return 'border-gold-line bg-gold-soft text-gold-ink';
  if (index === 1) return 'border-line-strong bg-surface-3 text-muted-strong';
  if (index === 2) return 'border-gold-line/70 bg-surface-2 text-gold-ink';
  return 'border-line bg-surface-2 text-muted';
}

export function LiveCompetitionPage() {
  const { slug = '' } = useParams();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [medalClass, setMedalClass] = useState('all');
  const [liveTatami, setLiveTatami] = useState('all');
  const [scheduleClass, setScheduleClass] = useState('all');
  const [scheduleTatami, setScheduleTatami] = useState('all');
  const [scheduleStatus, setScheduleStatus] = useState<ScheduleStatusFilter>('all');
  const requestedTab = searchParams.get('tab');
  const tab: LiveTab = TABS.some((item) => item.value === requestedTab)
    ? (requestedTab as LiveTab)
    : 'live';

  // Keep the active tab (and bracket event) in the URL so a hard refresh on
  // the bracket does not send the audience back to the live tab.
  const setTab = (value: LiveTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', value);
    setSearchParams(next, { replace: true });
  };

  const selectEvent = (eventId: string) => {
    const next = new URLSearchParams(searchParams);
    if (eventId) next.set('event', eventId);
    else next.delete('event');
    setSearchParams(next, { replace: true });
  };

  const mainQuery = useQuery({
    queryKey: ['public-competition', slug],
    queryFn: () => api<PublicCompetitionResponse>(`/public/competitions/${slug}`),
    enabled: Boolean(slug),
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
  });
  const liveQuery = useQuery({
    queryKey: ['public-live', slug],
    queryFn: () => api<PublicLiveResponse>(`/public/competitions/${slug}/live`),
    enabled: Boolean(slug),
    // Keep the tatami board current even on an unattended TV or a background
    // tab. Sockets push changes instantly; this interval is the fallback.
    refetchInterval: 5_000,
    refetchIntervalInBackground: true,
    staleTime: 0,
  });
  const scheduleQuery = useQuery({
    queryKey: ['public-schedule', slug],
    queryFn: () => api<PublicScheduleResponse>(`/public/competitions/${slug}/schedule`),
    enabled: Boolean(slug) && tab === 'jadwal',
  });
  const resultsQuery = useQuery({
    queryKey: ['public-results', slug],
    queryFn: () => api<PublicResultsResponse>(`/public/competitions/${slug}/results`),
    enabled: Boolean(slug) && tab === 'hasil',
  });
  const competition = mainQuery.data?.competition;
  const events = mainQuery.data?.events ?? [];
  const requestedEventId = searchParams.get('event');
  const chosenEventId =
    requestedEventId && events.some((event) => event.id === requestedEventId)
      ? requestedEventId
      : null;
  const selectedEventId = chosenEventId ?? events[0]?.id ?? null;

  const bracketQuery = useQuery({
    queryKey: ['public-bracket', selectedEventId],
    queryFn: () => api<PublicBracketResponse>(`/public/events/${selectedEventId}/bracket`),
    enabled: Boolean(selectedEventId) && tab === 'bagan',
    // While a match on this bracket is running, keep the score and status as
    // fresh as the live tab. Socket events refresh it instantly; this interval
    // is the fallback when realtime is unavailable or a payload is missed.
    refetchInterval: (query) =>
      query.state.data?.matches.some((match) => match.status === 'live') ? 5_000 : false,
    refetchIntervalInBackground: true,
  });

  useEffect(() => {
    document.title = competition ? `${competition.name} — Live` : 'Live — Tatami Arena';
  }, [competition]);

  useRoom(`comp:${slug}`, {
    'match:update': () => {
      void queryClient.invalidateQueries({ queryKey: ['public-live', slug] });
      void queryClient.invalidateQueries({ queryKey: ['public-schedule', slug] });
      void queryClient.invalidateQueries({ queryKey: ['public-results', slug] });
      void queryClient.invalidateQueries({ queryKey: ['public-bracket', selectedEventId] });
    },
    'match:state': (payload) => {
      void queryClient.invalidateQueries({ queryKey: ['public-live', slug] });
      // The bracket shows the running score too. Refresh it as soon as the
      // operator pushes a point instead of waiting for the fallback poll.
      // Competition rooms carry updates for every tatami; only refresh when
      // the payload belongs to the event currently on screen.
      const { eventId } = (payload ?? {}) as { eventId?: string };
      if (!eventId || eventId === selectedEventId) {
        void queryClient.invalidateQueries({ queryKey: ['public-bracket', selectedEventId] });
      }
    },
    'results:update': () => {
      void queryClient.invalidateQueries({ queryKey: ['public-live', slug] });
      void queryClient.invalidateQueries({ queryKey: ['public-results', slug] });
      void queryClient.invalidateQueries({ queryKey: ['public-competition', slug] });
      void queryClient.invalidateQueries({ queryKey: ['public-bracket', selectedEventId] });
    },
    'draw:update': () => {
      void queryClient.invalidateQueries({ queryKey: ['public-competition', slug] });
      void queryClient.invalidateQueries({ queryKey: ['public-bracket', selectedEventId] });
    },
  });

  const liveMatches = liveQuery.data?.live ?? [];
  const upcoming = liveQuery.data?.upcoming ?? [];
  const recentMatches = liveQuery.data?.recent ?? [];
  const stats = mainQuery.data?.stats;
  const selectedEvent = events.find((event) => event.id === selectedEventId) ?? null;
  const festivalMedalRows = mainQuery.data?.festivalMedalTable ?? [];
  const hasFestivalEvents =
    festivalMedalRows.length > 0 || events.some((event) => event.format === 'festival');
  const bracketIsFestival = bracketQuery.data
    ? bracketQuery.data.format === 'festival'
    : selectedEvent?.format === 'festival';
  const bracketPairCount = bracketQuery.data
    ? bracketQuery.data.matches.filter((match) => !match.isBronze).length
    : Math.ceil((selectedEvent?.entryCount ?? 0) / 2);

  const liveTatamiOptions = Array.from(
    new Set([
      ...(mainQuery.data?.tatamis ?? []),
      ...[...liveMatches, ...upcoming, ...recentMatches]
        .map((match) => match.tatami)
        .filter((value): value is number => value != null),
    ]),
  ).sort((a, b) => a - b);
  const activeLiveTatami = liveTatamiOptions.some((tatami) => String(tatami) === liveTatami)
    ? liveTatami
    : 'all';
  const matchesActiveLiveTatami = (matches: PublicMatch[]) =>
    activeLiveTatami === 'all'
      ? matches
      : matches.filter((match) => String(match.tatami) === activeLiveTatami);
  const visibleLiveMatches = matchesActiveLiveTatami(liveMatches);
  const visibleRecentMatches = matchesActiveLiveTatami(recentMatches);
  const visibleUpcomingMatches = matchesActiveLiveTatami(upcoming);

  // Medalists are grouped by event (the competition class). The dropdown keeps
  // one class on screen instead of mixing every class in the sidebar.
  const medalResults = mainQuery.data?.results ?? [];
  const medalClasses = Array.from(
    new Map(medalResults.map((row) => [row.eventId, row.eventName])).entries(),
  );
  const activeMedalClass = medalClasses.some(([id]) => id === medalClass) ? medalClass : 'all';
  const medalList =
    activeMedalClass === 'all'
      ? medalResults.slice(0, 6)
      : medalResults.filter((row) => row.eventId === activeMedalClass);

  // The schedule tab defaults to every tatami. Each card lists the classes
  // playing there; opening a class shows its running order and participants.
  const scheduleTatamiGroups = (scheduleQuery.data?.tatamis ?? []).map((group) => {
    const classesMap = new Map<
      string,
      {
        eventId: string;
        eventName: string;
        discipline: PublicMatch['discipline'];
        matches: PublicMatch[];
      }
    >();
    for (const match of group.matches) {
      const entry = classesMap.get(match.eventId) ?? {
        eventId: match.eventId,
        eventName: match.eventName,
        discipline: match.discipline,
        matches: [],
      };
      entry.matches.push(match);
      classesMap.set(match.eventId, entry);
    }
    const classes: ScheduleClassItem[] = [...classesMap.values()].map((item) => {
      const remainingMatches = item.matches.filter(
        (match) => !isFinishedMatchStatus(match.status),
      ).length;
      return {
        ...item,
        liveMatch: item.matches.find((match) => match.status === 'live') ?? null,
        totalMatches: item.matches.length,
        remainingMatches,
        allFinished: item.matches.length > 0 && remainingMatches === 0,
      };
    });
    return { tatami: group.tatami, classes };
  });
  const scheduleClassOptions = Array.from(
    new Map(
      scheduleTatamiGroups.flatMap((group) =>
        group.classes.map((item) => [item.eventId, item.eventName] as const),
      ),
    ).entries(),
  ).sort((a, b) => a[1].localeCompare(b[1]));
  const activeScheduleClass = scheduleClassOptions.some(([id]) => id === scheduleClass)
    ? scheduleClass
    : 'all';
  const scheduleTatamiOptions = (scheduleQuery.data?.tatamis ?? [])
    .map((group) => group.tatami)
    .sort((a, b) => a - b);
  const activeScheduleTatami = scheduleTatamiOptions.some(
    (tatami) => String(tatami) === scheduleTatami,
  )
    ? scheduleTatami
    : 'all';
  const visibleScheduleTatamis = scheduleTatamiGroups
    .filter(
      (group) =>
        activeScheduleTatami === 'all' || String(group.tatami) === activeScheduleTatami,
    )
    .map((group) => {
      const classes = group.classes
        .filter((item) => activeScheduleClass === 'all' || item.eventId === activeScheduleClass)
        .map((item) => ({
          ...item,
          matches: item.matches.filter((match) =>
            matchesScheduleStatusFilter(match, scheduleStatus),
          ),
        }))
        .filter((item) => item.matches.length > 0);
      return {
        ...group,
        liveClass: classes.find((item) => item.liveMatch) ?? null,
        classes,
      };
    })
    .filter((group) => group.classes.length > 0);

  // A hard refresh reloads the SPA at the top of the page. Remember where the
  // audience was reading (typically deep in the bracket) and return there once
  // the selected tab has rendered its data.
  const scrollKey = `live-scroll:${slug}:${tab}`;
  const initialScrollRef = useRef<number | null>(null);
  if (initialScrollRef.current === null) {
    let saved = 0;
    const navigation = performance.getEntriesByType('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (navigation?.type === 'reload') {
      try {
        saved = Number.parseFloat(sessionStorage.getItem(scrollKey) ?? '0');
      } catch {
        saved = 0;
      }
    }
    initialScrollRef.current = Number.isFinite(saved) ? saved : 0;
  }
  const [scrollRestored, setScrollRestored] = useState(false);
  const tabContentReady =
    tab === 'bagan'
      ? Boolean(selectedEventId) && (Boolean(bracketQuery.data) || bracketQuery.isError)
      : tab === 'jadwal'
        ? !scheduleQuery.isLoading
        : tab === 'hasil'
          ? !resultsQuery.isLoading
          : true;
  const contentReady = !mainQuery.isLoading && !liveQuery.isLoading && tabContentReady;

  useEffect(() => {
    if (!contentReady || scrollRestored) return;
    const saved = initialScrollRef.current ?? 0;
    const id = window.setTimeout(() => {
      if (saved > 0) window.scrollTo({ top: saved, behavior: 'auto' });
      setScrollRestored(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, [contentReady, scrollRestored]);

  useEffect(() => {
    if (!scrollRestored) return;
    const storeScroll = () => {
      try {
        sessionStorage.setItem(scrollKey, String(window.scrollY));
      } catch {
        // Storage can be unavailable in private modes; scrolling still works.
      }
    };
    // Seed the view's position on tab/event changes, then keep it current.
    storeScroll();
    window.addEventListener('scroll', storeScroll, { passive: true });
    return () => window.removeEventListener('scroll', storeScroll);
  }, [scrollRestored, scrollKey]);

  if (mainQuery.isLoading) {
    return (
      <div className="flex min-h-dvh flex-col bg-canvas">
        <header className="border-b border-white/10 bg-ink">
          <div className="mx-auto flex h-16 max-w-6xl items-center px-4 sm:px-6">
            <Brand compact />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
          <LoadingPanel label="Memuat turnamen" rows={4} className="min-h-[320px]" />
        </main>
      </div>
    );
  }

  if (mainQuery.isError || !competition) {
    return (
      <div className="grid min-h-dvh place-items-center bg-canvas px-6 py-12">
        <div className="w-full max-w-lg">
          <EmptyState
            icon={Trophy}
            title="Turnamen tidak ditemukan"
            description={formatApiError(mainQuery.error)}
            action={
              <Link to="/live" className={buttonClass('secondary')}>
                <ArrowLeft className="size-4" aria-hidden="true" /> Semua turnamen
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-ink text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/live" aria-label="Tatami Arena" className="shrink-0 rounded-[10px]">
            <Brand compact />
          </Link>
          <nav
            aria-label="Bagian turnamen live"
            className="hidden items-center gap-1 rounded-[12px] border border-white/10 bg-white/[0.05] p-1 md:flex"
          >
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setTab(item.value)}
                  aria-current={tab === item.value ? 'page' : undefined}
                  className={clsx(
                    'inline-flex min-h-9 items-center gap-1.5 rounded-[8px] px-3.5 text-[12.5px] font-semibold transition-colors duration-150',
                    tab === item.value
                      ? 'bg-paper text-ink shadow-sm'
                      : 'text-white/65 hover:bg-white/10 hover:text-white',
                  )}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </nav>
          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-2 rounded-[10px] border border-white/10 bg-white/[0.05] px-3 py-2 text-[10.5px] font-semibold uppercase leading-none tracking-[0.1em] text-white/80 sm:inline-flex">
              <span className="relative flex size-2" aria-hidden="true">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-aka opacity-60" />
                <span className="relative inline-flex size-2 rounded-full bg-aka" />
              </span>
              Siaran langsung
            </span>
            <ThemeToggle tone="onDark" />
          </div>
        </div>
      </header>

      <section className="border-b border-white/10 bg-ink pb-8 pt-8 text-white sm:pb-10 sm:pt-10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-white/60">
            <span className="inline-flex min-w-0 max-w-full items-start gap-1.5">
              <CalendarDays className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">
                {formatDate(competition.startDate)}
                {competition.endDate && competition.endDate !== competition.startDate
                  ? ` — ${formatDate(competition.endDate)}`
                  : ''}
              </span>
            </span>
            <span className="inline-flex min-w-0 max-w-full items-start gap-1.5">
              <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">
                {[competition.venue, competition.city].filter(Boolean).join(', ') ||
                  'Lokasi belum diisi'}
              </span>
            </span>
          </div>
          <h1 className="display-title mt-4 max-w-4xl break-words text-[38px] leading-[0.92] sm:text-6xl lg:text-7xl">
            {competition.name}
          </h1>
          {competition.organizer ? (
            <p className="mt-4 break-words text-[13px] leading-relaxed text-white/60">
              Diselenggarakan oleh{' '}
              <span className="font-semibold text-white/85">{competition.organizer}</span>
            </p>
          ) : null}

          <dl className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-white/12 bg-white/12 sm:grid-cols-4">
            {[
              { label: 'Pertandingan', value: stats?.matches ?? 0, icon: Trophy },
              { label: 'Atlet', value: stats?.athletes ?? 0, icon: Users },
              { label: 'Berlangsung', value: liveMatches.length, icon: CircleDot, live: true },
              { label: 'Selesai', value: stats?.completed ?? 0, icon: CheckCircle2 },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex min-w-0 flex-col justify-between gap-3 bg-ink px-4 py-4 sm:px-5 sm:py-5"
                >
                  <dt className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase leading-snug tracking-[0.1em] text-white/50">
                    <Icon
                      className={clsx(
                        'size-3.5 shrink-0',
                        item.live ? 'text-aka-bright' : 'text-white/50',
                      )}
                      aria-hidden="true"
                    />
                    {item.label}
                  </dt>
                  <dd
                    className={clsx(
                      'font-display text-[34px] font-semibold leading-none tnum sm:text-[40px]',
                      item.live ? 'text-aka-bright' : 'text-white',
                    )}
                  >
                    {item.value}
                  </dd>
                </div>
              );
            })}
          </dl>

          <nav
            aria-label="Bagian turnamen live"
            className="mt-5 grid grid-cols-4 gap-1 rounded-[14px] border border-white/10 bg-white/[0.06] p-1 md:hidden"
          >
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setTab(item.value)}
                  aria-current={tab === item.value ? 'page' : undefined}
                  className={clsx(
                    'flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-[9px] px-1 py-1.5 text-[11px] font-semibold transition-colors duration-150',
                    tab === item.value
                      ? 'bg-paper text-ink shadow-sm'
                      : 'text-white/60 hover:bg-white/10 hover:text-white',
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  <span className="leading-none">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </section>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {tab === 'live' ? (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-8">
              <section className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words font-display text-[30px] font-semibold uppercase leading-none text-fg sm:text-[36px]">
                      Sedang bertanding
                    </h2>
                    <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
                      Papan skor langsung dari tatami. Diperbarui otomatis saat operator mencatat
                      poin.
                    </p>
                  </div>
                  {liveMatches.length > 0 ? (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-aka-line bg-aka-soft px-3 py-1.5 text-[11.5px] font-semibold uppercase leading-none tracking-[0.06em] text-aka-ink">
                      <span className="size-1.5 animate-pulse rounded-full bg-aka" aria-hidden="true" />
                      {visibleLiveMatches.length} berlangsung
                    </span>
                  ) : null}
                </div>

                {liveTatamiOptions.length > 1 &&
                (liveMatches.length > 0 || upcoming.length > 0 || recentMatches.length > 0) ? (
                  <div className="panel-flat p-4">
                    <label htmlFor="live-tatami" className="field-label">
                      Filter tatami
                    </label>
                    <Select
                      id="live-tatami"
                      value={activeLiveTatami}
                      onChange={(event) => setLiveTatami(event.target.value)}
                    >
                      <option value="all">Semua tatami</option>
                      {liveTatamiOptions.map((tatami) => (
                        <option key={tatami} value={tatami}>
                          Tatami {tatami}
                        </option>
                      ))}
                    </Select>
                    <p className="field-hint">
                      Tampilkan pertandingan live, pemenang terbaru, dan antrean berikutnya pada
                      tatami tertentu.
                    </p>
                  </div>
                ) : null}

                {liveQuery.isLoading ? (
                  <LoadingPanel label="Memuat papan live" rows={3} />
                ) : liveMatches.length === 0 ? (
                  <div className="space-y-4">
                    <EmptyState
                      icon={Clock3}
                      title="Belum ada pertandingan berjalan"
                      description="Halaman ini diperbarui otomatis. Pertandingan yang dimulai operator akan langsung muncul di sini."
                    />
                    {visibleUpcomingMatches.length > 0 ? (
                      <Card className="overflow-hidden p-0">
                        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="grid size-8 shrink-0 place-items-center rounded-[9px] border border-line bg-surface-2 text-muted">
                              <CalendarClock className="size-4" aria-hidden="true" />
                            </span>
                            <h3 className="break-words font-display text-[22px] font-semibold uppercase leading-none text-fg">
                              Berikutnya
                            </h3>
                          </div>
                          <Badge tone="neutral" className="shrink-0">
                            {visibleUpcomingMatches.length} match
                          </Badge>
                        </div>
                        <div className="space-y-1.5 p-3 sm:p-4">
                          {visibleUpcomingMatches.slice(0, 6).map((match) => (
                            <UpcomingRow key={match.id} match={match} />
                          ))}
                        </div>
                      </Card>
                    ) : null}
                  </div>
                ) : visibleLiveMatches.length === 0 ? (
                  <EmptyState
                    icon={Clock3}
                    title={`Tidak ada pertandingan live di Tatami ${activeLiveTatami}`}
                    description={
                      visibleUpcomingMatches.length > 0
                        ? 'Pilih tatami lain atau lihat antrean pertandingan berikutnya di bawah.'
                        : 'Pilih tatami lain untuk melihat pertandingan yang sedang berjalan.'
                    }
                  />
                ) : (
                  <div className="space-y-4">
                    {visibleLiveMatches.map((match) => (
                      <LiveMatchCard key={match.id} match={match} />
                    ))}
                  </div>
                )}
              </section>

              {visibleRecentMatches.length > 0 ? (
                <section className="space-y-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-gold-line bg-gold-soft text-gold-ink">
                      <Trophy className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="break-words font-display text-[24px] font-semibold uppercase leading-none text-fg">
                        Pemenang pertandingan
                      </h3>
                      <p className="mt-1 text-[12px] text-muted">Baru diputuskan</p>
                    </div>
                  </div>
                  <Card className="overflow-hidden p-0">
                    <div className="divide-y divide-line">
                      {visibleRecentMatches.slice(0, 8).map((match) => (
                        <DecidedMatchRow key={match.id} match={match} />
                      ))}
                    </div>
                  </Card>
                </section>
              ) : null}

              {liveMatches.length > 0 && visibleUpcomingMatches.length > 0 ? (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-line bg-surface-2 text-muted-strong">
                        <CalendarClock className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="break-words font-display text-[24px] font-semibold uppercase leading-none text-fg">
                          Pertandingan berikutnya
                        </h3>
                        <p className="mt-1 text-[12px] text-muted">Antrean sesudah pertandingan live</p>
                      </div>
                    </div>
                    <Badge tone="neutral" className="shrink-0">
                      {visibleUpcomingMatches.length} match
                    </Badge>
                  </div>
                  <Card className="overflow-hidden p-0">
                    <div className="space-y-1.5 p-3 sm:p-4">
                      {visibleUpcomingMatches.slice(0, 8).map((match) => (
                        <UpcomingRow key={match.id} match={match} />
                      ))}
                    </div>
                  </Card>
                </section>
              ) : null}
            </div>

            <aside className="min-w-0 space-y-5" aria-label="Klasemen dan medali">
              <Card className="overflow-hidden p-0">
                <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-2 px-4 py-3.5 sm:px-5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-[9px] border border-gold-line bg-gold-soft text-gold-ink">
                      <Trophy className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="break-words font-display text-[22px] font-semibold uppercase leading-none text-fg">
                        Medali kontingen
                      </h3>
                      <p className="mt-1 text-[11.5px] text-muted">Klasemen utama</p>
                    </div>
                  </div>
                </div>
                <div className="p-3">
                  {(mainQuery.data?.medalTable.length ?? 0) === 0 ? (
                    <p className="px-2 py-5 text-center text-[12px] leading-relaxed text-muted">
                      Medali akan tampil setelah nomor pertama selesai.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {mainQuery.data?.medalTable.slice(0, 8).map((row, index) => (
                        <div
                          key={row.contingentId ?? row.contingent}
                          className={clsx(
                            'flex items-center gap-3 rounded-[10px] px-2.5 py-2',
                            index < 3 && 'bg-surface-2',
                          )}
                        >
                          <span
                            className={clsx(
                              'grid size-7 shrink-0 place-items-center rounded-[8px] border text-[12px] font-bold tnum',
                              rankChipClass(index),
                            )}
                          >
                            {index + 1}
                          </span>
                          <span className="min-w-0 flex-1 break-words text-[12.5px] font-semibold leading-snug text-fg">
                            {row.contingent}
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5 text-[12px] font-semibold tnum">
                            <span className="text-gold-ink" title="Emas">
                              {row.gold}
                              <span className="sr-only"> emas</span>
                            </span>
                            <span className="text-faint" aria-hidden="true">
                              /
                            </span>
                            <span className="text-muted-strong" title="Perak">
                              {row.silver}
                              <span className="sr-only"> perak</span>
                            </span>
                            <span className="text-faint" aria-hidden="true">
                              /
                            </span>
                            <span className="text-fg/70" title="Perunggu">
                              {row.bronze}
                              <span className="sr-only"> perunggu</span>
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Card>

              {hasFestivalEvents ? (
                <Card className="overflow-hidden p-0">
                  <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-2 px-4 py-3.5 sm:px-5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-[9px] border border-gold-line bg-gold-soft text-gold-ink">
                        <MedalIcon className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="break-words font-display text-[22px] font-semibold uppercase leading-none text-fg">
                          Klasemen festival
                        </h3>
                        <p className="mt-1 text-[11.5px] text-muted">Klasemen terpisah</p>
                      </div>
                    </div>
                  </div>
                  <div className="p-3">
                    {festivalMedalRows.length === 0 ? (
                      <p className="px-2 py-5 text-center text-[12px] leading-relaxed text-muted">
                        Medali festival akan tampil setelah nomor festival selesai.
                      </p>
                    ) : (
                      <FestivalMedalList rows={festivalMedalRows} />
                    )}
                    <p className="mt-2 border-t border-line px-2.5 pb-1 pt-3 text-[11.5px] leading-relaxed text-muted">
                      {FESTIVAL_STANDINGS_NOTE}
                    </p>
                  </div>
                </Card>
              ) : null}

              <Card className="p-4 sm:p-5">
                <div className="flex items-start gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-[9px] border border-gold-line bg-gold-soft text-gold-ink">
                    <MedalIcon className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="break-words font-display text-[22px] font-semibold uppercase leading-none text-fg">
                      Peraih medali terbaru
                    </h3>
                    <p className="mt-1 text-[11.5px] text-muted">
                      Hasil nomor yang sudah diputuskan
                    </p>
                  </div>
                </div>
                {medalClasses.length > 0 ? (
                  <div className="mt-4">
                    <label htmlFor="medal-class" className="field-label">
                      Kelas
                    </label>
                    <Select
                      id="medal-class"
                      value={activeMedalClass}
                      onChange={(event) => setMedalClass(event.target.value)}
                    >
                      <option value="all">Semua kelas</option>
                      {medalClasses.map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
                <div className="mt-3 space-y-1.5">
                  {medalList.length === 0 ? (
                    <p className="rounded-[12px] border border-dashed border-line-strong bg-surface-2 px-3.5 py-4 text-[12px] leading-relaxed text-muted">
                      Belum ada medali yang diputuskan.
                    </p>
                  ) : (
                    medalList.map((row) => (
                      <div
                        key={`${row.eventId}-${row.rank}-${row.athleteName}`}
                        className="flex items-center gap-2.5 rounded-[12px] border border-line bg-surface-2 px-3 py-2.5"
                      >
                        <span className="shrink-0">
                          <MedalBadge medal={row.medal} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-[12.5px] font-semibold leading-snug text-fg">
                            {row.athleteName}
                          </p>
                          <p className="mt-0.5 break-words text-[11px] font-medium uppercase leading-snug tracking-[0.04em] text-muted">
                            {row.contingent ?? 'Tanpa dojo'}
                          </p>
                          <p className="mt-0.5 break-words text-[11.5px] leading-snug text-muted">
                            {row.eventName}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </aside>
          </div>
        ) : null}

        {tab === 'bagan' ? (
          <div className="space-y-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="min-w-0">
                <h2 className="break-words font-display text-[30px] font-semibold uppercase leading-none text-fg sm:text-[36px]">
                  Bagan pertandingan
                </h2>
                <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
                  Pilih kelas untuk menampilkan bagan, skor langsung, dan peraih medalinya.
                </p>
              </div>
              {events.length > 0 ? (
                <div className="w-full lg:max-w-md">
                  <label htmlFor="bracket-event" className="field-label">
                    Kelas pertandingan
                  </label>
                  <Select
                    id="bracket-event"
                    value={selectedEventId ?? ''}
                    onChange={(event) => selectEvent(event.target.value)}
                  >
                    {events.map((event) => (
                      <option key={event.id} value={event.id}>
                        {event.name} — {event.discipline === 'kata' ? 'Kata' : 'Kumite'} •{' '}
                        {event.entryCount ?? 0} peserta
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}
            </div>

            {events.length === 0 ? (
              <EmptyState
                icon={LayoutGrid}
                title="Bagan belum diterbitkan"
                description="Panitia belum menerbitkan bagan untuk turnamen ini. Coba periksa kembali nanti."
              />
            ) : selectedEvent ? (
              <Card className="bracket-shell overflow-hidden p-0">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-bracket-line px-4 py-4 sm:px-5 sm:py-5">
                  <div className="min-w-0 flex-1 basis-56">
                    <h3 className="break-words font-display text-[26px] font-semibold uppercase leading-none text-fg sm:text-[30px]">
                      {selectedEvent.name}
                    </h3>
                    <p className="mt-1.5 break-words text-[12.5px] text-muted">
                      {eventMeta(selectedEvent)} • {selectedEvent.entryCount ?? 0} peserta
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <EventStatusBadge status={selectedEvent.status} />
                    {bracketIsFestival ? (
                      <>
                        <Badge tone="gold">Festival</Badge>
                        <Badge tone="neutral">{bracketPairCount} pertandingan</Badge>
                      </>
                    ) : (
                      <Badge tone="neutral">{selectedEvent.bracketSize ?? 0} slot</Badge>
                    )}
                  </div>
                </div>

                {bracketQuery.isLoading ? (
                  <div className="bg-bracket-panel p-3 sm:p-4">
                    <LoadingPanel label="Memuat bagan" rows={4} />
                  </div>
                ) : bracketQuery.isError ? (
                  <div className="bg-bracket-panel p-3 sm:p-4">
                    <EmptyState
                      icon={LayoutGrid}
                      title="Bagan belum tersedia"
                      description={formatApiError(bracketQuery.error)}
                    />
                  </div>
                ) : bracketIsFestival ? (
                  <div className="bg-bracket-panel p-3 sm:p-4">
                    <FestivalBoard matches={bracketQuery.data?.matches ?? []} />
                  </div>
                ) : (
                  <div className="bg-bracket-panel p-3 sm:p-4">
                    <BracketBoard matches={bracketQuery.data?.matches ?? []} dense />
                  </div>
                )}

                {(bracketQuery.data?.results.length ?? 0) > 0 ? (
                  <div className="border-t border-bracket-line bg-surface px-4 py-4 sm:px-5 sm:py-5">
                    <h4 className="font-display text-[22px] font-semibold uppercase leading-none text-fg">
                      {bracketIsFestival ? 'Medali peserta festival' : 'Peraih medali'}
                    </h4>
                    {bracketIsFestival ? (
                      <p className="mt-2 max-w-3xl text-[12.5px] leading-relaxed text-muted">
                        Semua peserta mendapat medali: emas untuk atlet yang pernah menang, perak
                        untuk atlet yang kalah.
                      </p>
                    ) : null}
                    <div
                      className={clsx(
                        'mt-3 grid gap-2',
                        bracketIsFestival ? 'sm:grid-cols-2' : 'sm:grid-cols-3',
                      )}
                    >
                      {bracketQuery.data?.results.map((row) => (
                        <div
                          key={`${row.rank}-${row.entryId}`}
                          className="min-w-0 rounded-[12px] border border-gold-line bg-gold-soft px-3 py-2.5"
                        >
                          <MedalBadge medal={row.medal} />
                          <p className="mt-2 break-words text-[12.5px] font-semibold leading-snug text-fg">
                            {row.athleteName}
                          </p>
                          <p className="mt-0.5 break-words text-[11.5px] uppercase leading-snug tracking-[0.04em] text-muted">
                            {row.contingent ?? '—'}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </Card>
            ) : null}
          </div>
        ) : null}

        {tab === 'jadwal' ? (
          <div className="space-y-5">
            <div className="min-w-0">
              <h2 className="break-words font-display text-[30px] font-semibold uppercase leading-none text-fg sm:text-[36px]">
                Jadwal tatami
              </h2>
              <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
                Urutan pertandingan semua tatami. Buka kelas untuk melihat urutan main dan
                pesertanya.
              </p>
            </div>

            {scheduleQuery.isLoading ? (
              <LoadingPanel label="Memuat jadwal tatami" rows={4} />
            ) : (scheduleQuery.data?.tatamis.length ?? 0) === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title="Jadwal belum tersedia"
                description="Pertandingan akan muncul di sini setelah bagan diterbitkan dan panitia menetapkan tatami."
              />
            ) : (
              <>
                <div className="panel-flat p-4 sm:p-5">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label htmlFor="schedule-tatami" className="field-label">
                        Filter tatami
                      </label>
                      <Select
                        id="schedule-tatami"
                        value={activeScheduleTatami}
                        onChange={(event) => setScheduleTatami(event.target.value)}
                      >
                        <option value="all">Semua tatami</option>
                        {scheduleTatamiOptions.map((tatami) => (
                          <option key={tatami} value={tatami}>
                            {tatami === 0 ? 'Belum ditentukan' : `Tatami ${tatami}`}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <label htmlFor="schedule-class" className="field-label">
                        Filter kelas
                      </label>
                      <Select
                        id="schedule-class"
                        value={activeScheduleClass}
                        onChange={(event) => setScheduleClass(event.target.value)}
                      >
                        <option value="all">Semua kelas</option>
                        {scheduleClassOptions.map(([id, name]) => (
                          <option key={id} value={id}>
                            {name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <label htmlFor="schedule-status" className="field-label">
                        Filter status
                      </label>
                      <Select
                        id="schedule-status"
                        value={scheduleStatus}
                        onChange={(event) =>
                          setScheduleStatus(event.target.value as ScheduleStatusFilter)
                        }
                      >
                        <option value="all">Semua pertandingan</option>
                        <option value="upcoming">Belum selesai</option>
                        <option value="done">Sudah selesai</option>
                      </Select>
                    </div>
                  </div>
                  <p className="field-hint">
                    Default menampilkan semua tatami, kelas, dan status. Gunakan filter untuk
                    menyaring jadwal.
                  </p>
                </div>

                {visibleScheduleTatamis.length === 0 ? (
                  <EmptyState
                    icon={CalendarClock}
                    title="Tidak ada pertandingan yang cocok"
                    description="Coba pilih tatami, kelas, atau status lain. Jadwal akan muncul setelah panitia menetapkan pertandingan."
                  />
                ) : (
                  <div className="grid gap-4 xl:grid-cols-2">
                    {visibleScheduleTatamis.map((group) => {
                      const total = group.classes.reduce(
                        (sum, item) => sum + item.matches.length,
                        0,
                      );
                      const liveMatch = group.liveClass?.liveMatch ?? null;
                      return (
                        <Card key={group.tatami} className="min-w-0 overflow-hidden p-0">
                          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line bg-surface-2 px-4 py-4 sm:px-5">
                            <div className="min-w-0">
                              <h3 className="break-words font-display text-[26px] font-semibold uppercase leading-none text-fg">
                                {group.tatami === 0 ? 'Belum ditentukan' : `Tatami ${group.tatami}`}
                              </h3>
                              <p className="mt-1.5 text-[12px] text-muted tnum">
                                {group.classes.length} kelas • {total} match
                              </p>
                            </div>
                            {group.liveClass ? (
                              <Badge tone="red" className="shrink-0">
                                <span
                                  className="size-1.5 animate-pulse rounded-full bg-aka"
                                  aria-hidden="true"
                                />
                                Sedang bertanding
                              </Badge>
                            ) : null}
                          </div>

                          {group.liveClass ? (
                            <div className="m-4 flex items-start gap-2.5 rounded-[12px] border border-aka-line bg-aka-soft px-3.5 py-3 sm:mx-5">
                              <span className="relative mt-1 flex size-2 shrink-0">
                                <span className="absolute inline-flex size-full animate-ping rounded-full bg-aka opacity-60" />
                                <span className="relative inline-flex size-2 rounded-full bg-aka" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-aka-ink">
                                    Kelas berjalan
                                  </p>
                                  <span className="rounded-[6px] border border-aka-line bg-surface px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] text-aka-ink">
                                    Sisa {group.liveClass.remainingMatches} match
                                  </span>
                                </div>
                                <p className="mt-1 break-words text-[13px] font-semibold leading-snug text-fg">
                                  {group.liveClass.eventName}
                                </p>
                                {liveMatch ? (
                                  <p className="mt-0.5 break-words text-[12px] leading-snug text-muted">
                                    {liveMatch.label} · {liveMatch.a?.name ?? 'Menunggu'} vs{' '}
                                    {liveMatch.b?.name ?? 'Menunggu'}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          ) : null}

                          <div className="divide-y divide-line">
                            {group.classes.map((item) => (
                              <ScheduleClassDetails
                                key={item.eventId}
                                item={item}
                                isLive={item.eventId === group.liveClass?.eventId}
                              />
                            ))}
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        ) : null}

        {tab === 'hasil' ? (
          <div className="space-y-5">
            <div className="min-w-0">
              <h2 className="break-words font-display text-[30px] font-semibold uppercase leading-none text-fg sm:text-[36px]">
                Medali &amp; juara
              </h2>
              <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
                Klasemen resmi dan hasil setiap nomor yang sudah diputuskan.
              </p>
            </div>

            {resultsQuery.isLoading ? (
              <LoadingPanel label="Memuat hasil resmi" rows={5} />
            ) : resultsQuery.isError ? (
              <EmptyState
                icon={Trophy}
                title="Hasil belum tersedia"
                description={formatApiError(resultsQuery.error)}
              />
            ) : (
              <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <div className="min-w-0 space-y-5">
                  <Card className="overflow-hidden p-0">
                    <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-2 px-4 py-3.5 sm:px-5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-[9px] border border-gold-line bg-gold-soft text-gold-ink">
                          <Trophy className="size-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="break-words font-display text-[22px] font-semibold uppercase leading-none text-fg">
                            Perolehan medali
                          </h3>
                          <p className="mt-1 text-[11.5px] text-muted">Klasemen kontingen</p>
                        </div>
                      </div>
                    </div>
                    {(resultsQuery.data?.medalTable.length ?? 0) === 0 ? (
                      <p className="px-5 py-10 text-center text-[12.5px] leading-relaxed text-muted">
                        Belum ada medali. Klasemen akan diperbarui otomatis setelah nomor selesai.
                      </p>
                    ) : (
                      <table className="w-full text-left text-[12.5px] tnum">
                        <thead>
                          <tr className="border-b border-line text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted">
                            <th className="w-10 px-2 py-2.5 sm:px-4">#</th>
                            <th className="px-1.5 py-2.5 sm:px-2">Kontingen</th>
                            <th className="px-1.5 py-2.5 text-center text-gold-ink sm:px-2">E</th>
                            <th className="px-1.5 py-2.5 text-center sm:px-2">P</th>
                            <th className="px-1.5 py-2.5 text-center sm:px-2">B</th>
                            <th className="px-2 py-2.5 text-center sm:px-4">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {resultsQuery.data?.medalTable.map((row, index) => (
                            <tr
                              key={row.contingentId ?? row.contingent}
                              className={clsx(
                                'border-b border-line/70 last:border-0',
                                index < 3 && 'bg-surface-2',
                              )}
                            >
                              <td className="px-2 py-2.5 sm:px-4">
                                <span
                                  className={clsx(
                                    'grid size-7 place-items-center rounded-[8px] border text-[12px] font-bold',
                                    rankChipClass(index),
                                  )}
                                >
                                  {index + 1}
                                </span>
                              </td>
                              <td className="break-words px-1.5 py-2.5 font-semibold leading-snug text-fg sm:px-2">
                                {row.contingent}
                              </td>
                              <td className="px-1.5 py-2.5 text-center font-bold text-gold-ink sm:px-2">
                                {row.gold}
                              </td>
                              <td className="px-1.5 py-2.5 text-center text-muted-strong sm:px-2">
                                {row.silver}
                              </td>
                              <td className="px-1.5 py-2.5 text-center text-fg/70 sm:px-2">
                                {row.bronze}
                              </td>
                              <td className="px-2 py-2.5 text-center font-bold text-fg sm:px-4">
                                {row.total}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </Card>

                  {(resultsQuery.data?.festivalMedalTable?.length ?? 0) > 0 ||
                  resultsQuery.data?.events.some((event) => event.format === 'festival') ? (
                    <Card className="overflow-hidden p-0">
                      <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-2 px-4 py-3.5 sm:px-5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="grid size-8 shrink-0 place-items-center rounded-[9px] border border-gold-line bg-gold-soft text-gold-ink">
                            <MedalIcon className="size-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <h3 className="break-words font-display text-[22px] font-semibold uppercase leading-none text-fg">
                              Klasemen festival
                            </h3>
                            <p className="mt-1 text-[11.5px] text-muted">Klasemen terpisah</p>
                          </div>
                        </div>
                      </div>
                      {(resultsQuery.data?.festivalMedalTable?.length ?? 0) === 0 ? (
                        <p className="px-5 py-8 text-center text-[12.5px] leading-relaxed text-muted">
                          Medali festival akan tampil setelah nomor festival selesai.
                        </p>
                      ) : (
                        <FestivalMedalTable
                          rows={resultsQuery.data?.festivalMedalTable ?? []}
                        />
                      )}
                      <p className="border-t border-line bg-surface-2 px-4 py-3 text-[11.5px] leading-relaxed text-muted sm:px-5">
                        {FESTIVAL_STANDINGS_NOTE}
                      </p>
                    </Card>
                  ) : null}
                </div>

                <div className="min-w-0 space-y-4">
                  {(resultsQuery.data?.events.length ?? 0) === 0 ? (
                    <EmptyState
                      icon={MedalIcon}
                      title="Belum ada nomor selesai"
                      description="Hasil per nomor akan muncul di sini setelah bagan diterbitkan dan pertandingan selesai."
                    />
                  ) : (
                    resultsQuery.data?.events.map((event) => {
                      const isFestivalEvent = event.format === 'festival';
                      return (
                        <Card key={event.id} className="overflow-hidden p-0">
                          <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-4 sm:px-5">
                            <div className="min-w-0 flex-1 basis-56">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                                {event.discipline === 'kata' ? 'Kata' : 'Kumite'}
                              </p>
                              <h3 className="mt-1 break-words font-display text-[24px] font-semibold uppercase leading-none text-fg sm:text-[26px]">
                                {event.name}
                              </h3>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isFestivalEvent ? <Badge tone="gold">Festival</Badge> : null}
                              <Badge tone={event.results.length > 0 ? 'green' : 'neutral'}>
                                {event.results.length > 0
                                  ? 'Selesai'
                                  : isFestivalEvent
                                    ? 'Belum selesai'
                                    : 'Belum ada hasil'}
                              </Badge>
                            </div>
                          </div>
                          {isFestivalEvent ? (
                            <p className="mx-4 mb-4 rounded-[10px] border border-gold-line bg-gold-soft px-3 py-2 text-[12px] leading-relaxed text-gold-ink sm:mx-5">
                              Semua peserta mendapat medali setelah seluruh pertandingan selesai:
                              emas untuk atlet yang pernah menang, perak untuk atlet yang kalah.
                            </p>
                          ) : null}
                          {event.results.length > 0 ? (
                            <div className="space-y-1.5 border-t border-line bg-surface-2/50 px-4 py-4 sm:px-5">
                              {event.results.map((row) => (
                                <div
                                  key={`${event.id}-${row.rank}-${row.athleteName}`}
                                  className="flex items-center gap-2.5 rounded-[10px] border border-line bg-surface px-3 py-2.5"
                                >
                                  {isFestivalEvent ? (
                                    <span className="shrink-0">
                                      <MedalBadge medal={row.medal} />
                                    </span>
                                  ) : (
                                    <span
                                      className={clsx(
                                        'grid size-7 shrink-0 place-items-center rounded-[8px] border text-[12px] font-bold tnum',
                                        rankChipClass(row.rank - 1),
                                      )}
                                    >
                                      {row.rank}
                                    </span>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="break-words text-[12.5px] font-semibold leading-snug text-fg">
                                      {row.athleteName}
                                    </p>
                                    <p className="mt-0.5 break-words text-[11.5px] uppercase leading-snug tracking-[0.04em] text-muted">
                                      {row.contingent ?? '—'}
                                    </p>
                                  </div>
                                  {isFestivalEvent ? null : (
                                    <span className="shrink-0">
                                      <MedalBadge medal={row.medal} />
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="border-t border-line px-4 py-4 text-[12.5px] leading-relaxed text-muted sm:px-5">
                              {isFestivalEvent
                                ? 'Medali peserta muncul setelah seluruh pertandingan festival selesai.'
                                : 'Pertandingan masih berjalan atau belum dimulai.'}
                            </p>
                          )}
                        </Card>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </main>

      <footer className="border-t border-white/10 bg-ink text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-[12px] text-white/55 sm:px-6">
          <span className="inline-flex items-center gap-2.5">
            <Trophy className="size-4 text-gold-bright" aria-hidden="true" />
            <span className="font-display text-[18px] font-semibold uppercase leading-none tracking-[0.08em] text-white">
              Tatami Arena
            </span>
          </span>
          <span className="min-w-0 break-words">{competition.name} • diperbarui otomatis</span>
        </div>
      </footer>
    </div>
  );
}

interface LiveKumiteSide {
  score?: number;
  senshu?: boolean;
  vrUsed?: number;
  penalties?: Array<{ type?: string }>;
}

interface LiveKumiteState {
  kind: 'kumite';
  status?: string;
  running?: boolean;
  remainingMs?: number;
  durationMs?: number;
  aka?: LiveKumiteSide;
  ao?: LiveKumiteSide;
}

interface LiveKataState {
  kind: 'kata';
  mode?: 'wkf' | 'flag';
  status?: string;
  aka?: { total?: number; votes?: number };
  ao?: { total?: number; votes?: number };
}

type LiveSnapshot = LiveKumiteState | LiveKataState;

function parseLiveState(result: Record<string, unknown> | null): LiveSnapshot | null {
  if (!result || typeof result !== 'object') return null;
  const kind = (result as { kind?: unknown }).kind;
  return kind === 'kumite' || kind === 'kata' ? (result as unknown as LiveSnapshot) : null;
}

function penaltyLabel(type?: string): string {
  return type && type in PENALTY_SHORT ? PENALTY_SHORT[type as PenaltyType] : '–';
}

function PenaltyStrip({
  penalties,
  align = 'left',
}: {
  penalties?: Array<{ type?: string }>;
  align?: 'left' | 'right';
}) {
  if (!penalties?.length) return null;
  return (
    <div className={clsx('mt-2 flex flex-wrap gap-1', align === 'right' && 'justify-end')}>
      {penalties.map((penalty, index) => (
        <span
          key={`${penalty.type ?? 'p'}-${index}`}
          className="rounded-[5px] border border-gold-line bg-gold-soft px-1.5 py-0.5 text-[10.5px] font-semibold leading-none text-gold-ink"
          title={penalty.type}
        >
          {penaltyLabel(penalty.type)}
        </span>
      ))}
    </div>
  );
}

function LiveClock({
  state,
  syncedAt,
}: {
  state: LiveKumiteState;
  syncedAt?: string | null;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!state.running) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [state.running]);

  const base = Math.max(0, state.remainingMs ?? 0);
  const synced = syncedAt ? new Date(syncedAt).getTime() : now;
  const elapsed = state.running ? Math.max(0, now - synced) : 0;
  const remaining = Math.max(0, base - elapsed);

  return (
    <span
      className={clsx(
        'font-display text-[28px] font-semibold leading-none tabular-nums tracking-tight sm:text-[34px]',
        remaining <= 30_000 ? 'text-gold-bright' : 'text-white',
        !state.running && 'opacity-60',
      )}
    >
      {formatClock(remaining)}
    </span>
  );
}

function ScheduleClassDetails({
  item,
  isLive,
}: {
  item: ScheduleClassItem;
  isLive: boolean;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);

  // Open the class that just went live, but leave it under the reader's
  // control afterwards (a forced `open` would re-expand on every refresh).
  useEffect(() => {
    if (isLive && detailsRef.current) detailsRef.current.open = true;
  }, [isLive]);

  return (
    <details ref={detailsRef} className={clsx('group', isLive && 'bg-aka-soft/35')}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-surface-2 sm:px-5 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">
          <p className="break-words text-[13px] font-semibold leading-snug text-fg">
            {item.eventName}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-medium uppercase tracking-[0.04em] text-muted">
            {isLive ? (
              <>
                <span className="inline-flex items-center gap-1 font-semibold text-aka-ink">
                  <span className="size-1.5 rounded-full bg-aka" aria-hidden="true" />
                  Sedang bertanding
                </span>
                <span className="text-faint" aria-hidden="true">
                  •
                </span>
                <span className="font-semibold text-aka-ink">
                  sisa {item.remainingMatches} dari {item.totalMatches} match
                </span>
              </>
            ) : item.allFinished ? (
              <>
                <span className="inline-flex items-center gap-1 font-semibold text-jade-ink">
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                  Selesai
                </span>
                <span className="text-faint" aria-hidden="true">
                  •
                </span>
                <span>{item.totalMatches} match</span>
              </>
            ) : (
              <>
                <span>{item.discipline === 'kata' ? 'Kata' : 'Kumite'}</span>
                <span className="text-faint" aria-hidden="true">
                  •
                </span>
                <span>{item.totalMatches} match</span>
                {item.remainingMatches > 0 && item.remainingMatches < item.totalMatches ? (
                  <>
                    <span className="text-faint" aria-hidden="true">
                      •
                    </span>
                    <span className="font-semibold text-gold-ink">
                      sisa {item.remainingMatches} match
                    </span>
                  </>
                ) : null}
              </>
            )}
          </div>
        </div>
        <span className="hidden shrink-0 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted group-open:hidden sm:inline">
          Lihat urutan
        </span>
        <ChevronDown
          className="size-4 shrink-0 text-muted transition-transform duration-150 group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>

      <div className="space-y-2 border-t border-line bg-surface px-4 py-3 sm:px-5">
        {item.matches.map((match) => (
          <div
            key={match.id}
            className={clsx(
              'rounded-[10px] border px-3 py-2.5',
              match.status === 'live'
                ? 'border-aka-line bg-aka-soft'
                : 'border-line bg-surface-2',
            )}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="grid size-6 shrink-0 place-items-center rounded-[7px] border border-line bg-surface text-[11.5px] font-semibold text-muted-strong tnum">
                {match.orderNo ?? match.matchNo}
              </span>
              <p className="min-w-0 flex-1 text-[11px] font-semibold uppercase leading-snug tracking-[0.08em] text-muted">
                {match.label}
              </p>
              <span className="shrink-0">
                <MatchStatusBadge status={match.status} />
              </span>
            </div>
            <p className="mt-2 min-w-0 break-words text-[12.5px] font-semibold leading-snug text-fg [overflow-wrap:anywhere]">
              {match.a?.name ?? 'Menunggu'}{' '}
              <span className="font-normal text-muted">vs</span>{' '}
              {match.b?.name ?? 'Menunggu'}
            </p>
            {match.status === 'completed' || match.status === 'walkover' ? (
              <p className="mt-1 break-words text-[12px] leading-snug text-jade-ink">
                Pemenang: {match.winner?.name ?? '—'}
                {match.scoreA != null || match.scoreB != null
                  ? ` • ${match.scoreA ?? 0}—${match.scoreB ?? 0}`
                  : ''}
              </p>
            ) : null}
          </div>
        ))}
      </div>
    </details>
  );
}

function LiveMatchCard({ match }: { match: PublicMatch }) {
  const isKata = match.discipline === 'kata';
  const snapshot = parseLiveState(match.result);
  const kumite = snapshot?.kind === 'kumite' ? snapshot : null;
  const kata = snapshot?.kind === 'kata' ? snapshot : null;
  const running = kumite ? kumite.running !== false : true;
  return (
    <article className="card-surface overflow-hidden border-aka-line">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-line bg-surface-2 px-3.5 py-2.5 sm:px-4">
        <div className="flex min-w-0 flex-1 basis-44 items-start gap-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[6px] border border-aka-line bg-aka-soft px-2 py-1 text-[10.5px] font-semibold uppercase leading-none tracking-[0.06em] text-aka-ink">
            <span className="size-1.5 animate-pulse rounded-full bg-aka" aria-hidden="true" />
            Live
          </span>
          <p className="min-w-0 break-words pt-0.5 text-[11.5px] font-semibold uppercase leading-snug tracking-[0.06em] text-fg sm:text-[12px]">
            {match.eventName}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted sm:text-[11.5px]">
          {match.tatami ? <span>Tatami {match.tatami}</span> : null}
          {match.tatami ? (
            <span className="text-faint" aria-hidden="true">
              •
            </span>
          ) : null}
          <span>{match.label}</span>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch">
        <div className="min-w-0 border-l-[4px] border-aka bg-aka-soft p-3 sm:p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase leading-none tracking-[0.12em] text-aka-ink sm:text-[12px]">
              Aka
            </p>
            {kumite?.aka?.senshu ? (
              <span className="shrink-0 rounded-[5px] border border-gold-line bg-gold-soft px-1.5 py-0.5 text-[9.5px] font-semibold uppercase leading-none tracking-[0.06em] text-gold-ink">
                Senshu
              </span>
            ) : null}
          </div>
          <p className="mt-2 break-words text-[14px] font-semibold leading-tight text-fg [overflow-wrap:anywhere] sm:text-[17px]">
            {match.a?.name ?? 'Menunggu'}
          </p>
          <p className="mt-1 break-words text-[11px] uppercase leading-snug tracking-[0.04em] text-muted [overflow-wrap:anywhere] sm:text-[11.5px]">
            {match.a?.contingent ?? '—'}
          </p>
          <PenaltyStrip penalties={kumite?.aka?.penalties} />
        </div>
        <div className="flex min-w-[102px] flex-col items-center justify-center gap-1.5 bg-ink px-3 py-4 text-white sm:min-w-[148px] sm:px-5">
          {isKata ? (
            <>
              <span className="text-center font-display text-[11px] font-semibold uppercase leading-none tracking-[0.12em] text-white/55 sm:text-[12px]">
                {kata?.mode === 'flag' ? 'Bendera' : 'Kata'}
              </span>
              <span className="whitespace-nowrap font-display text-[20px] font-semibold leading-none tabular-nums text-white sm:text-[28px]">
                {kata?.mode === 'flag'
                  ? `${kata?.aka?.votes ?? match.scoreA ?? 0} : ${kata?.ao?.votes ?? match.scoreB ?? 0}`
                  : `${(kata?.aka?.total ?? match.scoreA ?? 0).toFixed(2)} : ${(kata?.ao?.total ?? match.scoreB ?? 0).toFixed(2)}`}
              </span>
              <span className="text-center text-[10px] font-medium uppercase leading-tight tracking-[0.08em] text-white/50">
                {kata?.mode === 'flag' ? 'Suara juri' : 'Total nilai'}
              </span>
            </>
          ) : (
            <>
              {kumite ? <LiveClock state={kumite} syncedAt={match.updatedAt} /> : null}
              <span className="whitespace-nowrap font-display text-[30px] font-semibold leading-none tracking-tight sm:text-[38px]">
                <span className="text-aka-bright">{kumite?.aka?.score ?? match.scoreA ?? 0}</span>
                <span className="mx-1.5 text-[20px] text-white/30 sm:text-[24px]">:</span>
                <span className="text-ao-bright">{kumite?.ao?.score ?? match.scoreB ?? 0}</span>
              </span>
              <span className="text-center text-[10px] font-medium uppercase leading-tight tracking-[0.08em] text-white/50">
                {running ? 'Waktu berjalan' : 'Jeda'}
              </span>
            </>
          )}
        </div>
        <div className="min-w-0 border-r-[4px] border-ao bg-ao-soft p-3 text-right sm:p-4">
          <div className="flex items-start justify-between gap-2">
            {kumite?.ao?.senshu ? (
              <span className="shrink-0 rounded-[5px] border border-gold-line bg-gold-soft px-1.5 py-0.5 text-[9.5px] font-semibold uppercase leading-none tracking-[0.06em] text-gold-ink">
                Senshu
              </span>
            ) : (
              <span aria-hidden="true" />
            )}
            <p className="text-[11px] font-semibold uppercase leading-none tracking-[0.12em] text-ao-ink sm:text-[12px]">
              Ao
            </p>
          </div>
          <p className="mt-2 break-words text-[14px] font-semibold leading-tight text-fg [overflow-wrap:anywhere] sm:text-[17px]">
            {match.b?.name ?? 'Menunggu'}
          </p>
          <p className="mt-1 break-words text-[11px] uppercase leading-snug tracking-[0.04em] text-muted [overflow-wrap:anywhere] sm:text-[11.5px]">
            {match.b?.contingent ?? '—'}
          </p>
          <PenaltyStrip penalties={kumite?.ao?.penalties} align="right" />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-line bg-surface px-3.5 py-2.5 sm:px-4">
        <span className="inline-flex min-w-0 items-start gap-1.5 text-[11px] font-semibold uppercase leading-snug tracking-[0.06em] text-aka-ink sm:text-[11.5px]">
          <CircleDot className="mt-0.5 size-3 shrink-0 animate-pulse" aria-hidden="true" />
          <span className="min-w-0 break-words">
            {isKata
              ? kata?.mode === 'flag'
                ? `Voting bendera · ${kata?.aka?.votes ?? 0} : ${kata?.ao?.votes ?? 0}`
                : 'Penilaian juri berlangsung'
              : running
                ? 'Pertandingan berlangsung'
                : 'Waktu dijeda'}
          </span>
        </span>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] tabular-nums text-muted">
          {kumite ? (
            <span>
              VR {kumite.aka?.vrUsed ?? 0} : {kumite.ao?.vrUsed ?? 0}
            </span>
          ) : null}
          {match.startedAt ? (
            <span>
              Mulai{' '}
              {new Date(match.startedAt).toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function UpcomingRow({ match }: { match: PublicMatch }) {
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 rounded-[10px] border border-line bg-surface-2 px-3 py-2.5">
      <span className="grid size-7 shrink-0 place-items-center rounded-[8px] border border-line bg-surface text-[11.5px] font-semibold text-muted-strong tnum">
        {match.matchNo}
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <p className="break-words text-[11px] font-semibold uppercase leading-snug tracking-[0.06em] text-muted">
          {match.eventName} • {match.label}
        </p>
        <p className="mt-0.5 break-words text-[12.5px] font-semibold leading-snug text-fg">
          {match.a?.name ?? 'Menunggu'} <span className="font-normal text-muted">vs</span>{' '}
          {match.b?.name ?? 'Menunggu'}
        </p>
      </div>
      <span className="w-full shrink-0 pl-10 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted sm:ml-auto sm:w-auto sm:pl-0">
        {match.tatami ? `Tatami ${match.tatami}` : 'Belum dijadwalkan'}
      </span>
    </div>
  );
}

function DecidedMatchRow({ match }: { match: PublicMatch }) {
  return (
    <div className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border border-jade-line bg-jade-soft text-jade-ink">
        <Trophy className="size-3.5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-[11px] font-semibold uppercase leading-snug tracking-[0.06em] text-muted">
          {match.eventName} • {match.label}
          {match.tatami ? ` • Tatami ${match.tatami}` : ''}
        </p>
        <p className="mt-0.5 break-words text-[13px] font-semibold leading-snug text-fg">
          {match.winner?.name ?? 'Pemenang belum ditetapkan'}
        </p>
        <p className="mt-0.5 break-words text-[12px] leading-snug text-muted">
          {match.winner?.contingent ?? '—'}
          {match.loser?.name ? ` · mengalahkan ${match.loser.name}` : ''}
        </p>
      </div>
      <div className="shrink-0 text-right">
        {match.scoreA != null || match.scoreB != null ? (
          <p className="font-display text-[20px] font-semibold leading-none tabular-nums text-fg">
            {match.scoreA ?? 0}
            <span className="mx-1 text-faint">—</span>
            {match.scoreB ?? 0}
          </p>
        ) : (
          <p className="font-display text-[14px] font-semibold uppercase tracking-[0.06em] text-muted">
            {match.discipline === 'kata' ? 'Kata' : '—'}
          </p>
        )}
        <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-jade-ink">
          {match.status === 'walkover' ? 'WO' : 'Menang'}
        </p>
      </div>
    </div>
  );
}
