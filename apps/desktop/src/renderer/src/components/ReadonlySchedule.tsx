import clsx from 'clsx';
import { CalendarClock, ListFilter } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DevicePack, OperatorMatch } from '../lib/pack';
import {
  groupScheduleByTatami,
  selectScheduleMatches,
  type ScheduleStatusFilter,
} from '../lib/schedule';
import { DisciplinePill, SectionLabel, StatusPill } from './ui';

const STATUS_OPTIONS: Array<{ value: ScheduleStatusFilter; label: string }> = [
  { value: 'all', label: 'Semua status' },
  { value: 'live', label: 'Sedang bertanding' },
  { value: 'upcoming', label: 'Belum dimulai' },
  { value: 'done', label: 'Selesai' },
];

type TatamiFilter = number | 'all' | 'unset';

function isTerminal(match: OperatorMatch): boolean {
  return match.status === 'completed' || match.status === 'walkover';
}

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

  const visible = useMemo(
    () =>
      selectScheduleMatches(matches, {
        tatami: activeTatami,
        status: statusFilter,
        eventId: activeEvent,
      }),
    [matches, activeTatami, statusFilter, activeEvent],
  );
  const groups = useMemo(() => groupScheduleByTatami(visible), [visible]);
  const liveCount = visible.filter((match) => match.status === 'live').length;
  const doneCount = visible.filter(isTerminal).length;

  return (
    <div className="mx-auto w-full max-w-[1200px] px-5 py-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <SectionLabel>Jadwal pertandingan</SectionLabel>
          <p className="mt-1.5 text-[11.5px] text-slate-500">
            Urutan pertandingan per tatami sesuai jadwal terbaru. Penjadwalan dan perubahan hasil
            hanya dapat dilakukan di web.
          </p>
        </div>
        <div className="flex items-center gap-2 text-[10.5px] text-slate-500">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 font-semibold ring-1 ring-line">
            <CalendarClock className="size-3 text-slate-400" />
            {visible.length} pertandingan
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 font-semibold text-red-600 ring-1 ring-line">
            <span className="size-1.5 rounded-full bg-red-500" />
            {liveCount} berjalan
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 font-semibold text-emerald-700 ring-1 ring-line">
            {doneCount} selesai
          </span>
        </div>
      </div>

      <div className="op-card mt-3 grid gap-3 px-4 py-3 sm:grid-cols-2 lg:grid-cols-[180px_200px_minmax(0,1fr)]">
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
            {hasUnsetTatami ? <option value="unset">Belum dijadwalkan</option> : null}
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
            Nomor pertandingan
          </span>
          <select
            aria-label="Filter nomor pertandingan"
            value={activeEvent}
            onChange={(event) => setEventFilter(event.target.value)}
            className="op-input h-9 py-0 text-[12px] font-semibold"
          >
            <option value="all">Semua nomor pertandingan</option>
            {eventOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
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
              : 'Ubah filter tatami, status, atau nomor pertandingan untuk melihat jadwal lainnya.'}
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {groups.map((group) => (
            <section key={group.tatami == null ? 'unset' : `tatami-${group.tatami}`}>
              <div className="mb-2 flex items-center justify-between gap-3 px-1">
                <div className="flex items-center gap-2.5">
                  <span className="btn-primary grid size-7 place-items-center rounded-lg text-[11px] font-bold">
                    {group.tatami ?? '—'}
                  </span>
                  <div>
                    <SectionLabel>
                      {group.tatami == null ? 'Belum dijadwalkan' : `Tatami ${group.tatami}`}
                    </SectionLabel>
                    <p className="text-[11px] text-slate-500">
                      {group.matches.length} pertandingan • urut sesuai nomor urut
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                {group.matches.map((match) => (
                  <ScheduleRow key={match.id} match={match} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function ScheduleRow({ match }: { match: OperatorMatch }) {
  const live = match.status === 'live';
  const terminal = isTerminal(match);
  const akaWins = Boolean(match.winner && match.a && match.winner.entryId === match.a.entryId);
  const aoWins = Boolean(match.winner && match.b && match.winner.entryId === match.b.entryId);
  const hasScore = match.scoreA != null || match.scoreB != null;

  return (
    <article
      className={clsx(
        'op-card flex items-center gap-3 px-3 py-2.5',
        live && 'border-rose-300 bg-rose-50/70',
      )}
    >
      <div className="grid w-12 shrink-0 place-items-center rounded-xl border border-line bg-paper-soft px-1 py-1.5">
        <span
          className={clsx(
            'font-display text-lg font-bold leading-none',
            live ? 'text-rose-600' : 'text-ink',
          )}
          title={`Urutan ${match.orderNo ?? '—'} • Pertandingan M${match.matchNo}`}
        >
          {match.orderNo ?? '–'}
        </span>
        <span className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-slate-400">
          M{match.matchNo}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <DisciplinePill discipline={match.discipline} className="origin-left scale-90" />
          <p className="min-w-0 truncate text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">
            {match.eventName}
          </p>
          <span className="shrink-0 rounded bg-paper-deep px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-slate-500 ring-1 ring-line">
            {match.label}
          </span>
        </div>

        <div className="mt-1.5 grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
          <ParticipantLine
            side="aka"
            name={match.a?.name ?? 'Menunggu'}
            contingent={match.a?.contingent ?? null}
            score={match.scoreA}
            winner={terminal && akaWins}
            showScore={hasScore}
          />
          <ParticipantLine
            side="ao"
            name={match.b?.name ?? 'Menunggu'}
            contingent={match.b?.contingent ?? null}
            score={match.scoreB}
            winner={terminal && aoWins}
            showScore={hasScore}
          />
        </div>
      </div>

      <div className="flex w-[148px] shrink-0 flex-col items-end gap-1">
        <StatusPill status={match.status} />
        {match.winner && terminal ? (
          <p
            className="max-w-full truncate text-[10.5px] font-semibold text-emerald-700"
            title={`Pemenang: ${match.winner.name}`}
          >
            {match.winner.name}
          </p>
        ) : match.tatami == null ? (
          <p className="text-[10px] text-slate-400">Belum dijadwalkan</p>
        ) : null}
      </div>
    </article>
  );
}

function ParticipantLine({
  side,
  name,
  contingent,
  score,
  winner,
  showScore,
}: {
  side: 'aka' | 'ao';
  name: string;
  contingent: string | null;
  score: number | null;
  winner: boolean;
  showScore: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span
        className={clsx(
          'size-1.5 shrink-0 rounded-full',
          side === 'aka' ? 'bg-aka' : 'bg-ao',
        )}
      />
      <p
        className={clsx(
          'min-w-0 flex-1 truncate text-[12.5px]',
          winner ? 'font-bold text-ink' : 'font-medium text-slate-700',
        )}
        title={contingent ? `${name} — ${contingent}` : name}
      >
        {name}
        {contingent ? (
          <>
            {' '}
            <span className="text-[10px] font-normal uppercase tracking-wide text-slate-400">
              {contingent}
            </span>
          </>
        ) : null}
      </p>
      {showScore ? (
        <span
          className={clsx(
            'grid h-5 min-w-5 shrink-0 place-items-center rounded-md px-1 text-[11px] font-bold tabular-nums',
            winner
              ? 'bg-emerald-600 text-white'
              : 'bg-white text-slate-600 ring-1 ring-slate-200',
          )}
        >
          {score ?? 0}
        </span>
      ) : null}
    </div>
  );
}
