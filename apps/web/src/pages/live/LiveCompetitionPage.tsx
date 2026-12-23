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
  AthleteRef,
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
import { Badge, Card, EmptyState, Spinner } from '../../components/ui';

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
  entries?: AthleteRef[];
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

const LIVE_SELECT_CLASS =
  'w-full rounded-xl border border-line bg-paper-soft/55 px-3 py-2.5 text-[12px] font-semibold text-ink transition focus:border-ao focus:outline-none focus:ring-2 focus:ring-ao/15';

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
  const bracketParticipants = bracketQuery.data?.entries ?? [];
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
      <div className="grid min-h-dvh place-items-center bg-paper">
        <div className="flex flex-col items-center gap-3">
          <Spinner className="size-8" />
          <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            Memuat turnamen
          </p>
        </div>
      </div>
    );
  }

  if (mainQuery.isError || !competition) {
    return (
      <div className="grid min-h-dvh place-items-center bg-paper px-6">
        <div className="w-full max-w-lg">
          <EmptyState
            icon={Trophy}
            title="Turnamen tidak ditemukan"
            description={formatApiError(mainQuery.error)}
            action={
              <Link to="/live" className="inline-flex items-center gap-2 text-[12px] font-semibold text-ink hover:text-aka">
                <ArrowLeft className="size-4" /> Semua turnamen
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-ink text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/live" aria-label="Tatami Arena" className="shrink-0">
            <Brand compact />
          </Link>
          <div className="hidden items-center gap-1 md:flex">
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setTab(item.value)}
                  className={clsx(
                    'inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-[11.5px] font-semibold transition',
                    tab === item.value
                      ? 'bg-white text-ink'
                      : 'text-white/70 hover:bg-white/10 hover:text-white',
                  )}
                >
                  <Icon className="size-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-sm bg-emerald-400/10 px-2.5 py-1 text-[12px] font-bold uppercase tracking-[0.14em] text-emerald-300 ring-1 ring-emerald-400/20">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              Live
            </span>
            <ThemeToggle tone="onDark" />
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden bg-ink pb-10 text-white">
        <div className="absolute inset-0 texture-weave opacity-40" />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-white/60">
            <span className="inline-flex min-w-0 max-w-full items-start gap-1.5">
              <CalendarDays className="mt-0.5 size-3.5 shrink-0" />
              <span className="min-w-0 break-words">
                {formatDate(competition.startDate)}
                {competition.endDate && competition.endDate !== competition.startDate
                  ? ` — ${formatDate(competition.endDate)}`
                  : ''}
              </span>
            </span>
            <span className="inline-flex min-w-0 max-w-full items-start gap-1.5">
              <MapPin className="mt-0.5 size-3.5 shrink-0" />
              <span className="min-w-0 break-words">
                {[competition.venue, competition.city].filter(Boolean).join(', ') ||
                  'Lokasi belum diisi'}
              </span>
            </span>
          </div>
          <h1 className="display-title mt-3 max-w-4xl break-words text-[32px] leading-[0.95] sm:text-5xl sm:leading-[0.92] lg:text-6xl">
            {competition.name}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-white/70">
            <span className="inline-flex items-center gap-1.5">
              <Trophy className="size-3.5 text-gold" />
              <strong className="text-white">{stats?.matches ?? 0}</strong> pertandingan
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="size-3.5" />
              <strong className="text-white">{stats?.athletes ?? 0}</strong> atlet
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CircleDot className="size-3.5 text-emerald-400" />
              <strong className="text-white">{liveMatches.length}</strong> berlangsung
            </span>
            {competition.organizer ? (
              <span className="hidden sm:inline-flex">Diselenggarakan oleh {competition.organizer}</span>
            ) : null}
          </div>

          <div className="mt-6 flex flex-wrap gap-1.5 md:hidden">
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setTab(item.value)}
                  className={clsx(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold transition',
                    tab === item.value
                      ? 'bg-white text-ink'
                      : 'bg-white/10 text-white/60',
                  )}
                >
                  <Icon className="size-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6">
        {tab === 'live' ? (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="eyebrow">Papan live</p>
                  <h2 className="break-words font-display text-2xl font-semibold uppercase tracking-wide text-ink sm:text-3xl">
                    Sedang bertanding
                  </h2>
                </div>
                {liveMatches.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-sm bg-rose-50 px-3 py-1 text-[12px] font-bold uppercase tracking-[0.14em] text-rose-700 ring-1 ring-rose-200">
                    <span className="size-1.5 animate-pulse rounded-full bg-rose-500" />
                    {visibleLiveMatches.length} berlangsung
                  </span>
                ) : null}
              </div>

              {liveTatamiOptions.length > 1 &&
              (liveMatches.length > 0 || upcoming.length > 0 || recentMatches.length > 0) ? (
                <div className="rounded-2xl border border-line bg-white p-3 sm:p-4">
                  <label htmlFor="live-tatami" className="field-label">
                    Filter tatami
                  </label>
                  <select
                    id="live-tatami"
                    value={activeLiveTatami}
                    onChange={(event) => setLiveTatami(event.target.value)}
                    className={LIVE_SELECT_CLASS}
                  >
                    <option value="all">Semua tatami</option>
                    {liveTatamiOptions.map((tatami) => (
                      <option key={tatami} value={tatami}>
                        Tatami {tatami}
                      </option>
                    ))}
                  </select>
                  <p className="field-hint">
                    Tampilkan pertandingan live, pemenang terbaru, dan antrean berikutnya pada
                    tatami tertentu.
                  </p>
                </div>
              ) : null}

              {liveQuery.isLoading ? (
                <div className="grid place-items-center rounded-2xl border border-line bg-white py-20">
                  <Spinner className="size-7" />
                </div>
              ) : liveMatches.length === 0 ? (
                <div className="overflow-hidden rounded-2xl border border-line bg-white">
                  <div className="relative overflow-hidden bg-paper-soft px-6 py-12 text-center">
                    <div className="absolute inset-0 texture-dots opacity-30" />
                    <span className="relative mx-auto grid size-14 place-items-center rounded-lg bg-white text-slate-500 ring-1 ring-line">
                      <Clock3 className="size-6" />
                    </span>
                    <h3 className="relative mt-4 font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                      Belum ada pertandingan berjalan
                    </h3>
                    <p className="relative mx-auto mt-1.5 max-w-md text-[12px] leading-relaxed text-slate-500">
                      Halaman ini diperbarui otomatis. Pertandingan yang dimulai operator akan
                      langsung muncul di sini.
                    </p>
                  </div>
                  {visibleUpcomingMatches.length > 0 ? (
                    <div className="border-t border-line p-5">
                      <p className="eyebrow">Berikutnya</p>
                      <div className="mt-3 space-y-2">
                        {visibleUpcomingMatches.slice(0, 6).map((match) => (
                          <UpcomingRow key={match.id} match={match} />
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : visibleLiveMatches.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line bg-white px-6 py-10 text-center">
                  <h3 className="font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                    Tidak ada pertandingan live di Tatami {activeLiveTatami}
                  </h3>
                  <p className="mx-auto mt-1.5 max-w-md text-[12px] leading-relaxed text-slate-500">
                    {visibleUpcomingMatches.length > 0
                      ? 'Pilih tatami lain atau lihat antrean pertandingan berikutnya di bawah.'
                      : 'Pilih tatami lain untuk melihat pertandingan yang sedang berjalan.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {visibleLiveMatches.map((match) => (
                    <LiveMatchCard key={match.id} match={match} />
                  ))}
                </div>
              )}

              {visibleRecentMatches.length > 0 ? (
                <Card className="overflow-hidden p-0">
                  <div className="flex items-center justify-between gap-3 border-b border-line bg-paper-soft px-4 py-3.5 sm:px-5">
                    <div className="min-w-0">
                      <p className="eyebrow">Baru diputuskan</p>
                      <h3 className="break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                        Pemenang pertandingan
                      </h3>
                    </div>
                    <Trophy className="size-5 shrink-0 text-gold" />
                  </div>
                  <div className="divide-y divide-line/60">
                    {visibleRecentMatches.slice(0, 8).map((match) => (
                      <DecidedMatchRow key={match.id} match={match} />
                    ))}
                  </div>
                </Card>
              ) : null}

              {liveMatches.length > 0 && visibleUpcomingMatches.length > 0 ? (
                <Card className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="eyebrow">Antrean</p>
                      <h3 className="break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                        Pertandingan berikutnya
                      </h3>
                    </div>
                    <Badge tone="neutral" className="shrink-0">
                      {visibleUpcomingMatches.length} match
                    </Badge>
                  </div>
                  <div className="mt-3 space-y-2">
                    {visibleUpcomingMatches.slice(0, 8).map((match) => (
                      <UpcomingRow key={match.id} match={match} />
                    ))}
                  </div>
                </Card>
              ) : null}
            </div>

            <div className="min-w-0 space-y-4">
              <Card className="overflow-hidden p-0">
                <div className="flex items-center justify-between gap-3 border-b border-line bg-paper-soft px-4 py-3.5 sm:px-5">
                  <div className="min-w-0">
                    <p className="eyebrow">Klasemen</p>
                    <h3 className="break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                      Medali kontingen
                    </h3>
                  </div>
                  <Trophy className="size-5 shrink-0 text-gold" />
                </div>
                <div className="p-3">
                  {(mainQuery.data?.medalTable.length ?? 0) === 0 ? (
                    <p className="px-2 py-5 text-center text-[11.5px] leading-relaxed text-slate-500">
                      Medali akan tampil setelah nomor pertama selesai.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {mainQuery.data?.medalTable.slice(0, 8).map((row, index) => (
                        <div
                          key={row.contingentId ?? row.contingent}
                          className={clsx(
                            'flex items-center gap-3 rounded-xl px-2.5 py-2',
                            index < 3 ? 'bg-paper-soft' : '',
                          )}
                        >
                          <span
                            className={clsx(
                              'grid size-6 shrink-0 place-items-center rounded-sm text-[12px] font-bold',
                              index === 0
                                ? 'bg-amber-100 text-amber-800'
                                : index === 1
                                  ? 'bg-slate-200 text-slate-700'
                                  : index === 2
                                    ? 'bg-orange-100 text-orange-800'
                                    : 'bg-slate-100 text-slate-500',
                            )}
                          >
                            {index + 1}
                          </span>
                          <span className="min-w-0 flex-1 break-words text-[11.5px] font-semibold leading-snug text-ink">
                            {row.contingent}
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5 text-[12px] font-bold">
                            <span className="text-gold">{row.gold}</span>
                            <span className="text-slate-300">/</span>
                            <span className="text-slate-500">{row.silver}</span>
                            <span className="text-slate-300">/</span>
                            <span className="text-amber-700">{row.bronze}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Card>

              {hasFestivalEvents ? (
                <Card className="overflow-hidden p-0">
                  <div className="flex items-center justify-between gap-3 border-b border-line bg-paper-soft px-4 py-3.5 sm:px-5">
                    <div className="min-w-0">
                      <p className="eyebrow">Klasemen terpisah</p>
                      <h3 className="break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                        Klasemen festival
                      </h3>
                    </div>
                    <MedalIcon className="size-5 shrink-0 text-amber-600" />
                  </div>
                  <div className="p-3">
                    {festivalMedalRows.length === 0 ? (
                      <p className="px-2 py-5 text-center text-[11.5px] leading-relaxed text-slate-500">
                        Medali festival akan tampil setelah nomor festival selesai.
                      </p>
                    ) : (
                      <FestivalMedalList rows={festivalMedalRows} />
                    )}
                    <p className="px-2.5 pb-1 pt-2 text-[10.5px] leading-relaxed text-slate-500">
                      {FESTIVAL_STANDINGS_NOTE}
                    </p>
                  </div>
                </Card>
              ) : null}

              <Card className="p-5">
                <p className="eyebrow">Medali</p>
                <h3 className="mt-0.5 font-display text-xl font-semibold uppercase tracking-wide text-ink">
                  Peraih medali terbaru
                </h3>
                {medalClasses.length > 0 ? (
                  <select
                    value={activeMedalClass}
                    onChange={(event) => setMedalClass(event.target.value)}
                    aria-label="Pilih kelas peraih medali"
                    className={`mt-3 ${LIVE_SELECT_CLASS}`}
                  >
                    <option value="all">Semua kelas</option>
                    {medalClasses.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : null}
                <div className="mt-3 space-y-2">
                  {medalList.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-line bg-paper-soft px-3 py-4 text-[12px] leading-relaxed text-slate-500">
                      Belum ada medali yang diputuskan.
                    </p>
                  ) : (
                    medalList.map((row) => (
                      <div
                        key={`${row.eventId}-${row.rank}-${row.athleteName}`}
                        className="flex items-center gap-2.5 rounded-xl border border-line bg-paper-soft/55 px-3 py-2"
                      >
                        <span className="shrink-0">
                          <MedalBadge medal={row.medal} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-[12px] font-semibold leading-snug text-ink">
                            {row.athleteName}
                          </p>
                          <p className="break-words text-[12px] font-medium uppercase leading-snug tracking-wide text-slate-500">
                            {row.contingent ?? 'Tanpa dojo'}
                          </p>
                          <p className="break-words text-[12px] leading-snug text-slate-500">
                            {row.eventName}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>
          </div>
        ) : null}

        {tab === 'bagan' ? (
          <div className="space-y-5">
            <div>
              <p className="eyebrow">Bagan pertandingan</p>
              <h2 className="break-words font-display text-2xl font-semibold uppercase tracking-wide text-ink sm:text-3xl">
                Pilih kelas
              </h2>
            </div>

            {events.length === 0 ? (
              <EmptyState
                icon={LayoutGrid}
                title="Bagan belum diterbitkan"
                description="Panitia belum menerbitkan bagan untuk turnamen ini. Coba periksa kembali nanti."
              />
            ) : (
              <>
                <div className="rounded-2xl border border-line bg-white p-3 sm:p-4">
                  <label htmlFor="bracket-event" className="field-label">
                    Pilih kelas
                  </label>
                  <select
                    id="bracket-event"
                    value={selectedEventId ?? ''}
                    onChange={(event) => selectEvent(event.target.value)}
                    className={LIVE_SELECT_CLASS}
                  >
                    {events.map((event) => (
                      <option key={event.id} value={event.id}>
                        {event.name} — {event.discipline === 'kata' ? 'Kata' : 'Kumite'} •{' '}
                        {event.entryCount ?? 0} peserta
                      </option>
                    ))}
                  </select>
                  <p className="field-hint">
                    Pilih kelas untuk menampilkan bagan dan peraih medalinya.
                  </p>
                </div>

                {selectedEvent ? (
                  <Card className="bracket-shell p-4 sm:p-5">
                    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 basis-56">
                        <h3 className="break-words font-display text-xl font-semibold uppercase tracking-wide text-ink sm:text-2xl">
                          {selectedEvent.name}
                        </h3>
                        <p className="mt-0.5 break-words text-[12px] text-slate-500">
                          {eventMeta(selectedEvent)} • {selectedEvent.entryCount ?? 0} peserta
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <EventStatusBadge status={selectedEvent.status} />
                        {bracketIsFestival ? (
                          <>
                            <Badge tone="amber">Festival</Badge>
                            <Badge tone="neutral">{bracketPairCount} pertandingan</Badge>
                          </>
                        ) : (
                          <Badge tone="neutral">{selectedEvent.bracketSize ?? 0} slot</Badge>
                        )}
                      </div>
                    </div>

                    {bracketQuery.isLoading ? (
                      <div className="grid place-items-center py-20">
                        <Spinner className="size-7" />
                      </div>
                    ) : bracketQuery.isError ? (
                      <EmptyState
                        icon={LayoutGrid}
                        title="Bagan belum tersedia"
                        description={formatApiError(bracketQuery.error)}
                      />
                    ) : bracketIsFestival ? (
                      <div className="rounded-2xl border border-bracket-line bg-bracket-panel p-3 sm:p-4">
                        <FestivalBoard
                          matches={bracketQuery.data?.matches ?? []}
                          participants={bracketParticipants}
                          dense
                        />
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-bracket-line bg-bracket-panel p-3 sm:p-4">
                        <BracketBoard matches={bracketQuery.data?.matches ?? []} dense />
                      </div>
                    )}

                    {(bracketQuery.data?.results.length ?? 0) > 0 ? (
                      <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                        <p className="text-[12px] font-bold uppercase tracking-[0.16em] text-amber-800">
                          {bracketIsFestival ? 'Medali peserta festival' : 'Peraih medali'}
                        </p>
                        {bracketIsFestival ? (
                          <p className="mt-1 text-[11.5px] leading-relaxed text-amber-900/80">
                            Semua peserta mendapat medali: emas untuk atlet yang pernah menang,
                            perak untuk atlet yang kalah.
                          </p>
                        ) : null}
                        <div
                          className={clsx(
                            'mt-2 grid gap-2',
                            bracketIsFestival ? 'sm:grid-cols-2' : 'sm:grid-cols-3',
                          )}
                        >
                          {bracketQuery.data?.results.map((row) => (
                            <div
                              key={`${row.rank}-${row.entryId}`}
                              className="min-w-0 rounded-xl border border-amber-200/70 bg-bracket-card px-3 py-2"
                            >
                              <MedalBadge medal={row.medal} />
                              <p className="mt-1.5 break-words text-[11.5px] font-bold leading-snug text-ink">
                                {row.athleteName}
                              </p>
                              <p className="break-words text-[12px] uppercase leading-snug tracking-wide text-slate-500">
                                {row.contingent ?? '—'}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </Card>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {tab === 'jadwal' ? (
          <div className="space-y-5">
            <div>
              <p className="eyebrow">Jadwal tatami</p>
              <h2 className="break-words font-display text-2xl font-semibold uppercase tracking-wide text-ink sm:text-3xl">
                Urutan pertandingan
              </h2>
              <p className="mt-1 text-[11.5px] text-slate-500">
                Jadwal semua tatami. Buka kelas untuk melihat urutan main dan pesertanya.
              </p>
            </div>

            {scheduleQuery.isLoading ? (
              <div className="grid place-items-center rounded-2xl border border-line bg-white py-20">
                <Spinner className="size-7" />
              </div>
            ) : (scheduleQuery.data?.tatamis.length ?? 0) === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title="Jadwal belum tersedia"
                description="Pertandingan akan muncul di sini setelah bagan diterbitkan dan panitia menetapkan tatami."
              />
            ) : (
              <>
                <div className="rounded-2xl border border-line bg-white p-3 sm:p-4">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label htmlFor="schedule-tatami" className="field-label">
                        Filter tatami
                      </label>
                      <select
                        id="schedule-tatami"
                        value={activeScheduleTatami}
                        onChange={(event) => setScheduleTatami(event.target.value)}
                        className={LIVE_SELECT_CLASS}
                      >
                        <option value="all">Semua tatami</option>
                        {scheduleTatamiOptions.map((tatami) => (
                          <option key={tatami} value={tatami}>
                            {tatami === 0 ? 'Belum ditentukan' : `Tatami ${tatami}`}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="schedule-class" className="field-label">
                        Filter kelas
                      </label>
                      <select
                        id="schedule-class"
                        value={activeScheduleClass}
                        onChange={(event) => setScheduleClass(event.target.value)}
                        className={LIVE_SELECT_CLASS}
                      >
                        <option value="all">Semua kelas</option>
                        {scheduleClassOptions.map(([id, name]) => (
                          <option key={id} value={id}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="schedule-status" className="field-label">
                        Filter status
                      </label>
                      <select
                        id="schedule-status"
                        value={scheduleStatus}
                        onChange={(event) =>
                          setScheduleStatus(event.target.value as ScheduleStatusFilter)
                        }
                        className={LIVE_SELECT_CLASS}
                      >
                        <option value="all">Semua pertandingan</option>
                        <option value="upcoming">Belum selesai</option>
                        <option value="done">Sudah selesai</option>
                      </select>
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
                  <div className="grid gap-4 lg:grid-cols-2">
                    {visibleScheduleTatamis.map((group) => {
                      const total = group.classes.reduce(
                        (sum, item) => sum + item.matches.length,
                        0,
                      );
                      const liveMatch = group.liveClass?.liveMatch ?? null;
                      return (
                        <Card key={group.tatami} className="min-w-0 p-4">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="eyebrow">Tatami</p>
                              <h3 className="font-display text-2xl font-semibold uppercase tracking-wide text-ink">
                                {group.tatami === 0 ? 'Belum ditentukan' : `Tatami ${group.tatami}`}
                              </h3>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              <Badge tone={group.tatami === 0 ? 'neutral' : 'ink'}>
                                {total} match
                              </Badge>
                              {group.liveClass ? <Badge tone="red">Sedang bertanding</Badge> : null}
                            </div>
                          </div>
                          <p className="mt-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                            {group.classes.length} kelas
                          </p>

                          {group.liveClass ? (
                            <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">
                              <span className="relative mt-1 flex size-2 shrink-0">
                                <span className="absolute inline-flex size-full animate-ping rounded-full bg-rose-500/60" />
                                <span className="relative inline-flex size-2 rounded-full bg-rose-500" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-rose-600">
                                    Kelas berjalan
                                  </p>
                                  <span className="rounded-sm bg-white px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-rose-700 ring-1 ring-rose-200">
                                    Sisa {group.liveClass.remainingMatches} match
                                  </span>
                                </div>
                                <p className="mt-0.5 break-words text-[11.5px] font-semibold leading-snug text-ink">
                                  {group.liveClass.eventName}
                                </p>
                                {liveMatch ? (
                                  <p className="break-words text-[10px] leading-snug text-slate-500">
                                    {liveMatch.label} · {liveMatch.a?.name ?? 'Menunggu'} vs{' '}
                                    {liveMatch.b?.name ?? 'Menunggu'}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          ) : null}

                          <div className="mt-3 space-y-2">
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
            <div>
              <p className="eyebrow">Hasil resmi</p>
              <h2 className="break-words font-display text-2xl font-semibold uppercase tracking-wide text-ink sm:text-3xl">
                Medali & juara
              </h2>
            </div>

            {resultsQuery.isLoading ? (
              <div className="grid place-items-center rounded-2xl border border-line bg-white py-20">
                <Spinner className="size-7" />
              </div>
            ) : resultsQuery.isError ? (
              <EmptyState
                icon={Trophy}
                title="Hasil belum tersedia"
                description={formatApiError(resultsQuery.error)}
              />
            ) : (
              <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <div className="min-w-0 space-y-4">
                <Card className="overflow-hidden p-0">
                  <div className="flex items-center justify-between gap-3 border-b border-line bg-paper-soft px-4 py-3.5 sm:px-5">
                    <div className="min-w-0">
                      <p className="eyebrow">Klasemen</p>
                      <h3 className="break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                        Perolehan medali
                      </h3>
                    </div>
                    <Trophy className="size-5 shrink-0 text-gold" />
                  </div>
                  {(resultsQuery.data?.medalTable.length ?? 0) === 0 ? (
                    <p className="px-5 py-10 text-center text-[11.5px] leading-relaxed text-slate-500">
                      Belum ada medali. Klasemen akan diperbarui otomatis setelah nomor selesai.
                    </p>
                  ) : (
                    <table className="w-full text-left text-[12px]">
                      <thead>
                        <tr className="border-b border-line text-[10px] font-bold uppercase tracking-[0.06em] text-slate-500 sm:text-[12px] sm:tracking-[0.14em]">
                          <th className="w-10 px-2 py-2.5 sm:w-auto sm:px-4">#</th>
                          <th className="px-1.5 py-2.5 sm:px-2">Kontingen</th>
                          <th className="px-1.5 py-2.5 text-center text-gold sm:px-2">E</th>
                          <th className="px-1.5 py-2.5 text-center sm:px-2">P</th>
                          <th className="px-1.5 py-2.5 text-center text-amber-700 sm:px-2">B</th>
                          <th className="px-2 py-2.5 text-center sm:px-4">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {resultsQuery.data?.medalTable.map((row, index) => (
                          <tr
                            key={row.contingentId ?? row.contingent}
                            className={clsx(
                              'border-b border-line/60 last:border-0',
                              index < 3 && 'bg-paper-soft',
                            )}
                          >
                            <td className="px-2 py-2.5 sm:px-4">
                              <span
                                className={clsx(
                                  'grid size-6 place-items-center rounded-sm text-[12px] font-bold',
                                  index === 0
                                    ? 'bg-amber-100 text-amber-800'
                                    : index === 1
                                      ? 'bg-slate-200 text-slate-700'
                                      : index === 2
                                        ? 'bg-orange-100 text-orange-800'
                                        : 'bg-slate-100 text-slate-500',
                                )}
                              >
                                {index + 1}
                              </span>
                            </td>
                            <td className="break-words px-1.5 py-2.5 font-semibold leading-snug text-ink sm:px-2">
                              {row.contingent}
                            </td>
                            <td className="px-1.5 py-2.5 text-center font-bold text-gold sm:px-2">
                              {row.gold}
                            </td>
                            <td className="px-1.5 py-2.5 text-center text-slate-600 sm:px-2">
                              {row.silver}
                            </td>
                            <td className="px-1.5 py-2.5 text-center text-amber-700 sm:px-2">
                              {row.bronze}
                            </td>
                            <td className="px-2 py-2.5 text-center font-bold text-ink sm:px-4">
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
                    <div className="flex items-center justify-between gap-3 border-b border-line bg-paper-soft px-4 py-3.5 sm:px-5">
                      <div className="min-w-0">
                        <p className="eyebrow">Klasemen terpisah</p>
                        <h3 className="break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                          Klasemen festival
                        </h3>
                      </div>
                      <MedalIcon className="size-5 shrink-0 text-amber-600" />
                    </div>
                    {(resultsQuery.data?.festivalMedalTable?.length ?? 0) === 0 ? (
                      <p className="px-5 py-8 text-center text-[11.5px] leading-relaxed text-slate-500">
                        Medali festival akan tampil setelah nomor festival selesai.
                      </p>
                    ) : (
                      <FestivalMedalTable rows={resultsQuery.data?.festivalMedalTable ?? []} />
                    )}
                    <p className="border-t border-line/60 px-4 py-2.5 text-[10.5px] leading-relaxed text-slate-500 sm:px-5">
                      {FESTIVAL_STANDINGS_NOTE}
                    </p>
                  </Card>
                ) : null}
                </div>

                <div className="space-y-4">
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
                        <Card key={event.id} className="p-4">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 basis-56">
                              <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-slate-500">
                                {event.discipline === 'kata' ? 'Kata' : 'Kumite'}
                              </p>
                              <h3 className="break-words font-display text-lg font-semibold uppercase leading-tight tracking-wide text-ink sm:text-xl">
                                {event.name}
                              </h3>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isFestivalEvent ? <Badge tone="amber">Festival</Badge> : null}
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
                            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                              Semua peserta mendapat medali setelah seluruh pertandingan selesai:
                              emas untuk atlet yang pernah menang, perak untuk atlet yang kalah.
                            </p>
                          ) : null}
                          {event.results.length > 0 ? (
                            <div className="mt-3 space-y-1.5">
                              {event.results.map((row) => (
                                <div
                                  key={`${event.id}-${row.rank}-${row.athleteName}`}
                                  className="flex items-center gap-2.5 rounded-xl border border-line bg-paper-soft/55 px-3 py-2"
                                >
                                  {isFestivalEvent ? (
                                    <span className="shrink-0">
                                      <MedalBadge medal={row.medal} />
                                    </span>
                                  ) : (
                                    <span className="grid size-6 shrink-0 place-items-center rounded-sm bg-white text-[12px] font-bold text-slate-600 ring-1 ring-line">
                                      {row.rank}
                                    </span>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="break-words text-[11.5px] font-semibold leading-snug text-ink">
                                      {row.athleteName}
                                    </p>
                                    <p className="break-words text-[12px] uppercase leading-snug tracking-wide text-slate-500">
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
                            <p className="mt-2 text-[12px] text-slate-500">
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

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-[12px] text-slate-500 sm:px-6">
          <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-[0.16em]">
            <Trophy className="size-3.5 text-gold" /> Tatami Arena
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
          className="rounded bg-amber-100 px-1.5 py-0.5 text-[12px] font-bold leading-none text-amber-800 ring-1 ring-amber-200"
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
        'font-display text-2xl font-bold leading-none tabular-nums tracking-tight sm:text-3xl',
        remaining <= 30_000 ? 'text-rose-600' : 'text-ink',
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
    <details
      ref={detailsRef}
      className={clsx(
        'group rounded-xl border bg-paper-soft/55',
        isLive ? 'border-rose-200 bg-white' : 'border-line',
      )}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">
          <p className="break-words text-[11.5px] font-semibold leading-snug text-ink">
            {item.eventName}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] uppercase tracking-wide text-slate-500">
            {isLive ? (
              <>
                <span className="inline-flex items-center gap-1 font-bold text-rose-600">
                  <span className="size-1.5 rounded-full bg-rose-500" />
                  Sedang bertanding
                </span>
                <span className="text-slate-300">•</span>
                <span className="font-bold text-rose-600">
                  sisa {item.remainingMatches} dari {item.totalMatches} match
                </span>
              </>
            ) : item.allFinished ? (
              <>
                <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                  <CheckCircle2 className="size-3" />
                  Selesai
                </span>
                <span className="text-slate-300">•</span>
                <span>{item.totalMatches} match</span>
              </>
            ) : (
              <>
                <span>{item.discipline === 'kata' ? 'Kata' : 'Kumite'}</span>
                <span className="text-slate-300">•</span>
                <span>{item.totalMatches} match</span>
                {item.remainingMatches > 0 && item.remainingMatches < item.totalMatches ? (
                  <>
                    <span className="text-slate-300">•</span>
                    <span className="font-semibold text-amber-700">
                      sisa {item.remainingMatches} match
                    </span>
                  </>
                ) : null}
              </>
            )}
          </div>
        </div>
        <span className="hidden shrink-0 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500 group-open:hidden sm:inline">
          Lihat urutan
        </span>
        <ChevronDown className="size-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
      </summary>

      <div className="space-y-2 border-t border-line bg-white px-3 py-2.5">
        {item.matches.map((match) => (
          <div
            key={match.id}
            className={clsx(
              'rounded-xl border px-3 py-2.5',
              match.status === 'live'
                ? 'border-rose-300 bg-rose-50'
                : 'border-line bg-paper-soft/55',
            )}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-white text-[12px] font-bold text-slate-500 ring-1 ring-line">
                {match.orderNo ?? match.matchNo}
              </span>
              <p className="min-w-0 flex-1 text-[11px] font-bold uppercase leading-snug tracking-[0.1em] text-slate-500">
                {match.label}
              </p>
              <span className="shrink-0">
                <MatchStatusBadge status={match.status} />
              </span>
            </div>
            <p className="mt-1.5 min-w-0 break-words text-[11.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              {match.a?.name ?? 'Menunggu'}{' '}
              <span className="font-normal text-slate-500">vs</span>{' '}
              {match.b?.name ?? 'Menunggu'}
            </p>
            {match.status === 'completed' || match.status === 'walkover' ? (
              <p className="mt-0.5 break-words text-[12px] text-emerald-700">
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
    <article className="overflow-hidden rounded-2xl border border-rose-200 bg-white shadow-[0_20px_45px_-35px_rgba(190,18,60,0.6)]">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-rose-100 bg-rose-50/70 px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 flex-1 basis-40 items-start gap-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-sm bg-rose-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-white sm:text-[12px] sm:tracking-[0.14em]">
            <span className="size-1.5 animate-pulse rounded-full bg-white" />
            Live
          </span>
          <p className="min-w-0 break-words pt-0.5 text-[11.5px] font-bold uppercase leading-snug tracking-[0.08em] text-rose-900 sm:text-[12px] sm:tracking-[0.1em]">
            {match.eventName}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-rose-700 sm:text-[12px] sm:tracking-[0.12em]">
          {match.tatami ? <span>Tatami {match.tatami}</span> : null}
          <span>•</span>
          <span>{match.label}</span>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch">
        <div className="min-w-0 bg-gradient-to-br from-red-50 to-white p-2.5 sm:p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-aka sm:text-[12px] sm:tracking-[0.18em]">
              Aka
            </p>
            {kumite?.aka?.senshu ? (
              <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.1em] text-amber-800 ring-1 ring-amber-200">
                Senshu
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 break-words text-[13px] font-bold leading-tight text-ink [overflow-wrap:anywhere] sm:text-[15px]">
            {match.a?.name ?? 'Menunggu'}
          </p>
          <p className="mt-0.5 break-words text-[11px] uppercase leading-snug tracking-wide text-slate-500 [overflow-wrap:anywhere] sm:text-[12px]">
            {match.a?.contingent ?? '—'}
          </p>
          <PenaltyStrip penalties={kumite?.aka?.penalties} />
        </div>
        <div className="flex min-w-[84px] flex-col items-center justify-center gap-1 border-x border-line/70 bg-paper-soft px-2 py-3 sm:min-w-[112px] sm:px-4">
          {isKata ? (
            <>
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500 sm:text-[12px] sm:tracking-[0.14em]">
                {kata?.mode === 'flag' ? 'Bendera' : 'Kata'}
              </span>
              <span className="whitespace-nowrap font-display text-[17px] font-bold leading-none tabular-nums text-ink sm:text-xl">
                {kata?.mode === 'flag'
                  ? `${kata?.aka?.votes ?? match.scoreA ?? 0} : ${kata?.ao?.votes ?? match.scoreB ?? 0}`
                  : `${(kata?.aka?.total ?? match.scoreA ?? 0).toFixed(2)} : ${(kata?.ao?.total ?? match.scoreB ?? 0).toFixed(2)}`}
              </span>
              <span className="text-center text-[9px] font-bold uppercase leading-tight tracking-[0.1em] text-slate-500 sm:text-[9.5px] sm:tracking-[0.16em]">
                {kata?.mode === 'flag' ? 'Suara juri' : 'Total nilai'}
              </span>
            </>
          ) : (
            <>
              {kumite ? <LiveClock state={kumite} syncedAt={match.updatedAt} /> : null}
              <span className="whitespace-nowrap font-display text-2xl font-bold leading-none tracking-tight text-ink sm:text-3xl">
                <span className="text-aka">{kumite?.aka?.score ?? match.scoreA ?? 0}</span>
                <span className="mx-1 text-lg text-slate-300 sm:mx-1.5 sm:text-xl">:</span>
                <span className="text-ao">{kumite?.ao?.score ?? match.scoreB ?? 0}</span>
              </span>
              <span className="text-center text-[9px] font-bold uppercase leading-tight tracking-[0.1em] text-slate-500 sm:text-[9.5px] sm:tracking-[0.16em]">
                {running ? 'Waktu berjalan' : 'Jeda'}
              </span>
            </>
          )}
        </div>
        <div className="min-w-0 bg-gradient-to-bl from-blue-50 to-white p-2.5 text-right sm:p-4">
          <div className="flex items-start justify-between gap-2">
            {kumite?.ao?.senshu ? (
              <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.1em] text-amber-800 ring-1 ring-amber-200">
                Senshu
              </span>
            ) : (
              <span />
            )}
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-ao sm:text-[12px] sm:tracking-[0.18em]">
              Ao
            </p>
          </div>
          <p className="mt-1.5 break-words text-[13px] font-bold leading-tight text-ink [overflow-wrap:anywhere] sm:text-[15px]">
            {match.b?.name ?? 'Menunggu'}
          </p>
          <p className="mt-0.5 break-words text-[11px] uppercase leading-snug tracking-wide text-slate-500 [overflow-wrap:anywhere] sm:text-[12px]">
            {match.b?.contingent ?? '—'}
          </p>
          <PenaltyStrip penalties={kumite?.ao?.penalties} align="right" />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line bg-white px-3 py-2 sm:px-4">
        <span className="inline-flex min-w-0 items-start gap-1.5 text-[11px] font-semibold uppercase leading-snug tracking-[0.08em] text-rose-600 sm:text-[12px] sm:tracking-[0.12em]">
          <CircleDot className="mt-0.5 size-3 shrink-0 animate-pulse" />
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
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] tabular-nums text-slate-500 sm:text-[12px]">
          {kumite ? <span>VR {kumite.aka?.vrUsed ?? 0} : {kumite.ao?.vrUsed ?? 0}</span> : null}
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
    <div className="flex flex-wrap items-start gap-x-2.5 gap-y-1 rounded-xl border border-line bg-paper-soft/55 px-3 py-2">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white text-[12px] font-bold text-slate-500 ring-1 ring-line">
        {match.matchNo}
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <p className="break-words text-[12px] font-bold uppercase leading-snug tracking-[0.08em] text-slate-500">
          {match.eventName} • {match.label}
        </p>
        <p className="break-words text-[12px] font-semibold leading-snug text-ink">
          {match.a?.name ?? 'Menunggu'} <span className="font-normal text-slate-500">vs</span>{' '}
          {match.b?.name ?? 'Menunggu'}
        </p>
      </div>
      <span className="w-full shrink-0 pl-9 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500 sm:ml-auto sm:w-auto sm:pl-0 sm:text-[12px] sm:tracking-[0.12em]">
        {match.tatami ? `Tatami ${match.tatami}` : 'Belum dijadwalkan'}
      </span>
    </div>
  );
}

function DecidedMatchRow({ match }: { match: PublicMatch }) {
  return (
    <div className="flex items-start gap-3 px-3 py-3 sm:px-4">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
        <Trophy className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-[12px] font-bold uppercase leading-snug tracking-[0.1em] text-slate-500 sm:tracking-[0.12em]">
          {match.eventName} • {match.label}
          {match.tatami ? ` • Tatami ${match.tatami}` : ''}
        </p>
        <p className="break-words text-[12.5px] font-bold leading-snug text-ink">
          {match.winner?.name ?? 'Pemenang belum ditetapkan'}
        </p>
        <p className="break-words text-[12px] leading-snug text-slate-500">
          {match.winner?.contingent ?? '—'}
          {match.loser?.name ? ` · mengalahkan ${match.loser.name}` : ''}
        </p>
      </div>
      <div className="shrink-0 text-right">
        {match.scoreA != null || match.scoreB != null ? (
          <p className="font-display text-lg font-bold leading-none tabular-nums text-ink">
            {match.scoreA ?? 0}
            <span className="mx-1 text-slate-300">—</span>
            {match.scoreB ?? 0}
          </p>
        ) : (
          <p className="font-display text-sm font-bold uppercase tracking-[0.08em] text-slate-500">
            {match.discipline === 'kata' ? 'Kata' : '—'}
          </p>
        )}
        <p className="mt-1 text-[12px] font-bold uppercase tracking-[0.12em] text-emerald-700">
          {match.status === 'walkover' ? 'WO' : 'Menang'}
        </p>
      </div>
    </div>
  );
}
