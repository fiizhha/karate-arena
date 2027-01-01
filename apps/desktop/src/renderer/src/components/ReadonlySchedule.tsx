import clsx from 'clsx';
import { CheckCircle2, ChevronDown, CircleDot, Clock3, ListFilter } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DevicePack, OperatorMatch } from '../lib/pack';
import {
  buildScheduleGroups,
  type ScheduleClassItem,
  type ScheduleClassStatus,
  type ScheduleStatusFilter,
} from '../lib/schedule';

const STATUS_OPTIONS: Array<{ value: ScheduleStatusFilter; label: string }> = [
  { value: 'all', label: 'Semua status' },
  { value: 'live', label: 'Sedang bertanding' },
  { value: 'upcoming', label: 'Belum dimulai' },
  { value: 'done', label: 'Selesai' },
];

type TatamiFilter = number | 'all' | 'unset';

const CLASS_TONES: Record<ScheduleClassStatus, { row: string; pill: string; text: string }> = {
  upcoming: {
    row: 'border-ao-line bg-ao-soft/50 hover:bg-ao-soft/80',
    pill: 'border-ao-line bg-paper-soft text-ao-ink',
    text: 'text-ao-ink',
  },
  partial: {
    row: 'border-gold-line bg-gold-soft/60 hover:bg-gold-soft',
    pill: 'border-gold-line bg-paper-soft text-gold-ink',
    text: 'text-gold-ink',
  },
  live: {
    row: 'border-aka bg-aka-soft hover:bg-aka-soft',
    pill: 'border-aka-line bg-paper-soft text-aka-ink',
    text: 'text-aka-ink',
  },
  done: {
    row: 'border-jade bg-jade-soft/70 hover:bg-jade-soft',
    pill: 'border-jade-line bg-paper-soft text-jade-ink',
    text: 'text-jade-ink',
  },
};

export function ReadonlySchedule({
  matches,
  pack,
}: {
  matches: OperatorMatch[];
  pack: DevicePack | null;
}) {
  const [tatamiFilter, setTatamiFilter] = useState<TatamiFilter>('all');
  const [statusFilter, setStatusFilter] = useState<ScheduleStatusFilter>('all');
  const [eventFilter, setEventFilter] = useState<string>('all');

  const base = useMemo(
    () => matches.filter((match) => match.status !== 'walkover' && match.status !== 'empty'),
    [matches],
  );

  const tatamiValues = useMemo(
    () =>
      [...new Set(base.map((match) => match.tatami).filter((value): value is number => value != null))].sort(
        (left, right) => left - right,
      ),
    [base],
  );
  const hasUnsetTatami = base.some((match) => match.tatami == null);
  const totalTatami = useMemo(
    () => new Set(base.map((match) => match.tatami ?? null)).size,
    [base],
  );

  const eventOptions = useMemo(() => {
    const ids = new Set(base.map((match) => match.eventId));
    const fromPack = (pack?.events ?? [])
      .filter((event) => ids.has(event.id))
      .sort((left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name))
      .map((event) => [event.id, event.name] as const);
    const known = new Set(fromPack.map(([id]) => id));
    const fallback = new Map<string, string>();
    for (const match of base) {
      if (!known.has(match.eventId)) fallback.set(match.eventId, match.eventName);
    }
    return [...fromPack, ...[...fallback.entries()].sort((a, b) => a[1].localeCompare(b[1]))];
  }, [base, pack]);

  const activeTatami: TatamiFilter =
    tatamiFilter === 'all' ||
    (tatamiFilter === 'unset' ? hasUnsetTatami : tatamiValues.includes(tatamiFilter))
      ? tatamiFilter
      : 'all';
  const activeEvent =
    eventFilter === 'all' || eventOptions.some(([id]) => id === eventFilter) ? eventFilter : 'all';
  const hasFilters = activeTatami !== 'all' || statusFilter !== 'all' || activeEvent !== 'all';

  const groups = useMemo(
    () =>
      buildScheduleGroups(matches, {
        tatami: activeTatami,
        status: statusFilter,
        eventId: activeEvent,
      }),
    [matches, activeTatami, statusFilter, activeEvent],
  );

  const visibleMatches = useMemo(
    () => groups.flatMap((group) => group.classes.flatMap((item) => item.matches)),
    [groups],
  );
  const liveCount = visibleMatches.filter((match) => match.status === 'live').length;
  const doneCount = visibleMatches.filter((match) => match.status === 'completed').length;

  const resetFilters = () => {
    setTatamiFilter('all');
    setStatusFilter('all');
    setEventFilter('all');
  };

  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 py-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[24px] font-semibold uppercase leading-none text-ink">
            Jadwal tatami
          </h2>
          <p className="mt-1.5 max-w-2xl text-[12px] leading-relaxed text-slate-500">
            Urutan pertandingan semua tatami. Buka kelas untuk melihat urutan main dan pesertanya.
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
            Hanya baca — penjadwalan dan perubahan hasil dilakukan di web.
          </p>
        </div>
        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <p className="text-[11.5px] text-slate-500 tnum" role="status" aria-live="polite">
            {hasFilters
              ? `${groups.length} dari ${totalTatami} tatami · ${visibleMatches.length} match`
              : `${totalTatami} tatami · ${base.length} match`}
          </p>
          <div className="flex items-center gap-2 text-[10.5px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 font-semibold text-red-600 ring-1 ring-line">
              <span className="size-1.5 rounded-full bg-red-500" />
              {liveCount} berjalan
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 font-semibold text-jade-ink ring-1 ring-line">
              {doneCount} selesai
            </span>
          </div>
        </div>
      </div>

      <div className="op-card mt-3 grid gap-3 px-4 py-3 sm:grid-cols-2 lg:grid-cols-[180px_200px_minmax(0,1fr)_auto]">
        <label className="block">
          <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.14em] text-slate-500">
            Tatami
          </span>
          <select
            aria-label="Filter tatami"
            value={String(activeTatami)}
            onChange={(event) => {
              const value = event.target.value;
              setTatamiFilter(value === 'all' || value === 'unset' ? value : Number(value));
            }}
            className="op-input h-9 py-0 text-[12px] font-semibold"
          >
            <option value="all">Semua tatami</option>
            {tatamiValues.map((value) => (
              <option key={value} value={value}>
                Tatami {value}
              </option>
            ))}
            {hasUnsetTatami ? <option value="unset">Belum ditentukan</option> : null}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.14em] text-slate-500">
            Status
          </span>
          <select
            aria-label="Filter status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as ScheduleStatusFilter)}
            className="op-input h-9 py-0 text-[12px] font-semibold"
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-2 lg:col-span-1">
          <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.14em] text-slate-500">
            Kelas
          </span>
          <select
            aria-label="Filter kelas"
            value={activeEvent}
            onChange={(event) => setEventFilter(event.target.value)}
            className="op-input h-9 py-0 text-[12px] font-semibold"
          >
            <option value="all">Semua kelas</option>
            {eventOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end sm:col-span-2 lg:col-span-1">
          <button
            type="button"
            onClick={resetFilters}
            disabled={!hasFilters}
            className="inline-flex h-9 items-center rounded-xl border border-line bg-white px-3 text-[11.5px] font-semibold text-slate-600 transition hover:border-slate-300 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            Hapus filter
          </button>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="op-card mt-3 px-6 py-12 text-center">
          <ListFilter className="mx-auto size-7 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Tidak ada pertandingan yang cocok
          </p>
          <p className="mx-auto mt-1 max-w-md text-[12px] leading-relaxed text-slate-500">
            {base.length === 0
              ? 'Jadwal akan muncul setelah panitia menerbitkan bagan di web.'
              : 'Ubah filter tatami, status, atau kelas untuk melihat jadwal lainnya.'}
          </p>
        </div>
      ) : (
        <div className="mt-4 grid items-start gap-4 xl:grid-cols-2">
          {groups.map((group) => {
            const total = group.classes.reduce((sum, item) => sum + item.totalMatches, 0);
            const liveMatch = group.liveClass?.liveMatch ?? null;
            return (
              <section
                key={group.tatami == null ? 'unset' : `tatami-${group.tatami}`}
                className="op-card min-w-0 overflow-hidden p-0"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
                  <div className="min-w-0">
                    <h3 className="break-words font-display text-[21px] font-semibold uppercase leading-none text-ink">
                      {group.tatami == null ? 'Belum ditentukan' : `Tatami ${group.tatami}`}
                    </h3>
                    <p className="mt-1.5 text-[12px] text-slate-500 tnum">
                      {group.classes.length} kelas • {total} match
                    </p>
                  </div>
                  {group.liveClass ? (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[3px] border border-aka-line bg-aka-soft px-2 py-1 text-[11px] font-semibold uppercase leading-none tracking-[0.06em] text-aka-ink">
                      <span
                        className="size-1.5 animate-pulse rounded-full bg-aka"
                        aria-hidden="true"
                      />
                      Sedang bertanding
                    </span>
                  ) : null}
                </div>

                {group.liveClass ? (
                  <div className="flex items-start gap-2.5 border-y border-aka-line bg-aka-soft px-4 py-3 sm:px-5">
                    <span className="relative mt-1 flex size-2 shrink-0">
                      <span className="absolute inline-flex size-full animate-ping rounded-full bg-aka opacity-60" />
                      <span className="relative inline-flex size-2 rounded-full bg-aka" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-aka-ink">
                          Kelas berjalan
                        </p>
                        <span className="rounded-[2px] border border-aka-line bg-white px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-aka-ink tnum">
                          Sisa {group.liveClass.remainingMatches} match
                        </span>
                      </div>
                      <p className="mt-1 break-words text-[13px] font-semibold leading-snug text-ink">
                        {group.liveClass.eventName}
                      </p>
                      {liveMatch ? (
                        <p className="mt-0.5 break-words text-[12px] leading-snug text-slate-600">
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
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function classStatusLabel(item: ScheduleClassItem): string {
  if (item.status === 'live') return 'Sedang bertanding';
  if (item.status === 'done') return 'Selesai';
  if (item.status === 'partial') return `Sisa ${item.remainingMatches} match`;
  return 'Belum dimulai';
}

function ScheduleClassDetails({
  item,
  isLive,
}: {
  item: ScheduleClassItem;
  isLive: boolean;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);

  // Open the class that just went live, but leave it under the operator's
  // control afterwards (a forced `open` would re-expand on every sync).
  useEffect(() => {
    if (isLive && detailsRef.current) detailsRef.current.open = true;
  }, [isLive]);

  const tone = CLASS_TONES[item.status];

  return (
    <details ref={detailsRef} className="group">
      <summary
        className={clsx(
          'flex min-h-14 cursor-pointer list-none items-center gap-3 border-l-4 px-4 py-3 transition-colors duration-150 sm:px-5 [&::-webkit-details-marker]:hidden',
          tone.row,
        )}
      >
        <div className="min-w-0 flex-1">
          <p className="break-words text-[13px] font-semibold leading-snug text-ink">
            {item.eventName}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] font-medium uppercase tracking-[0.04em] text-slate-500">
            <span
              className={clsx(
                'inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 font-semibold leading-none tracking-[0.06em]',
                tone.pill,
              )}
            >
              {item.status === 'live' ? (
                <span className="relative flex size-1.5" aria-hidden="true">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-aka opacity-60" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-aka" />
                </span>
              ) : item.status === 'done' ? (
                <CheckCircle2 className="size-3" aria-hidden="true" />
              ) : item.status === 'partial' ? (
                <CircleDot className="size-3" aria-hidden="true" />
              ) : (
                <Clock3 className="size-3" aria-hidden="true" />
              )}
              {classStatusLabel(item)}
            </span>
            <span className="text-slate-400" aria-hidden="true">
              •
            </span>
            <span>{item.discipline === 'kata' ? 'Kata' : 'Kumite'}</span>
            <span className="text-slate-400" aria-hidden="true">
              •
            </span>
            <span className={clsx(item.status === 'live' && 'font-semibold text-aka-ink')}>
              {item.status === 'live'
                ? `sisa ${item.remainingMatches} dari ${item.totalMatches} match`
                : `${item.totalMatches} match`}
            </span>
          </div>
        </div>
        <span
          className={clsx(
            'hidden shrink-0 text-[11px] font-semibold uppercase tracking-[0.06em] group-open:hidden sm:inline',
            tone.text,
          )}
        >
          Lihat urutan
        </span>
        <ChevronDown
          className={clsx(
            'size-4 shrink-0 transition-transform duration-150 group-open:rotate-180',
            tone.text,
          )}
          aria-hidden="true"
        />
      </summary>

      <div className="space-y-2 border-t border-line bg-paper-soft px-4 py-3 sm:px-5">
        {item.matches.map((match) => (
          <ScheduleMatchRow key={match.id} match={match} />
        ))}
      </div>
    </details>
  );
}

function ScheduleMatchRow({ match }: { match: OperatorMatch }) {
  const isLive = match.status === 'live';
  const done = match.status === 'completed';
  const ready = match.status === 'ready';

  return (
    <div
      className={clsx(
        'border-l-[3px] px-3 py-2.5',
        isLive
          ? 'border-aka bg-aka-soft'
          : done
            ? 'border-jade bg-jade-soft/60'
            : ready
              ? 'border-ao-line bg-ao-soft/45'
              : 'border-line bg-white',
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="w-5 shrink-0 text-[12px] font-semibold text-slate-600 tnum">
          {match.orderNo ?? match.matchNo}
        </span>
        <p className="min-w-0 flex-1 text-[11px] font-semibold uppercase leading-snug tracking-[0.08em] text-slate-500">
          {match.label}
        </p>
        <ScheduleMatchStatusBadge status={match.status} />
      </div>
      <p className="mt-2 min-w-0 break-words text-[12.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
        {match.a?.name ?? 'Menunggu'}{' '}
        <span className="font-normal text-slate-500">vs</span>{' '}
        {match.b?.name ?? 'Menunggu'}
      </p>
      {done ? (
        <p className="mt-1 break-words text-[12px] leading-snug text-jade-ink">
          Pemenang: {match.winner?.name ?? '—'}
          {match.scoreA != null || match.scoreB != null
            ? ` • ${match.scoreA ?? 0}–${match.scoreB ?? 0}`
            : ''}
        </p>
      ) : null}
    </div>
  );
}

function ScheduleMatchStatusBadge({ status }: { status: OperatorMatch['status'] }) {
  if (status === 'live') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-aka-line bg-aka-soft px-1.5 py-0.5 text-[11px] font-semibold uppercase leading-[1.45] tracking-[0.07em] text-aka-ink">
        <CircleDot className="size-3 animate-pulse" aria-hidden="true" /> Live
      </span>
    );
  }
  const map: Record<string, { label: string; className: string }> = {
    ready: {
      label: 'Siap',
      className: 'border-ao-line bg-ao-soft text-ao-ink',
    },
    completed: {
      label: 'Selesai',
      className: 'border-jade-line bg-jade-soft text-jade-ink',
    },
    pending: {
      label: 'Menunggu',
      className: 'border-line bg-paper-deep text-slate-600',
    },
  };
  const item = map[status] ?? map.pending;
  return (
    <span
      className={clsx(
        'inline-flex shrink-0 items-center rounded-[3px] border px-1.5 py-0.5 text-[11px] font-semibold uppercase leading-[1.45] tracking-[0.07em]',
        item.className,
      )}
    >
      {item.label}
    </span>
  );
}
