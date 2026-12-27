import { ArrowUpRight, CalendarDays, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Competition } from '../lib/types';
import { formatDate } from '@karate/core';
import { Badge } from './ui';

const STATUS: Record<string, { label: string; tone: 'neutral' | 'blue' | 'green' | 'amber' | 'ink' }> = {
  draft: { label: 'Draf', tone: 'neutral' },
  open: { label: 'Pendaftaran', tone: 'blue' },
  running: { label: 'Berjalan', tone: 'amber' },
  completed: { label: 'Selesai', tone: 'green' },
};

export function CompetitionCard({ competition }: { competition: Competition; index?: number }) {
  const status = STATUS[competition.status] ?? { label: competition.status, tone: 'neutral' as const };
  const location = [competition.venue, competition.city].filter(Boolean).join(', ') || 'Lokasi belum diisi';
  const dateRange =
    competition.startDate
      ? `${formatDate(competition.startDate)}${
          competition.endDate && competition.endDate !== competition.startDate
            ? ` – ${formatDate(competition.endDate)}`
            : ''
        }`
      : 'Tanggal belum diisi';

  return (
    <Link
      to={`/kompetisi/${competition.id}`}
      className="card-surface group flex min-w-0 flex-col p-4 transition-colors duration-150 hover:border-line-strong sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="flex flex-wrap items-center gap-1.5">
          <Badge tone={status.tone}>{status.label}</Badge>
          {competition.myRole === 'admin' ? <Badge tone="blue">Dibagikan</Badge> : null}
        </span>
        <ArrowUpRight
          className="size-4 shrink-0 text-faint transition-colors duration-150 group-hover:text-fg"
          aria-hidden="true"
        />
      </div>

      <h3 className="mt-3 break-words font-display text-[23px] font-semibold uppercase leading-[1.04] text-fg">
        {competition.name}
      </h3>

      <div className="mt-2.5 grid gap-1 pb-4 text-[12px] leading-snug text-muted">
        <p className="flex items-start gap-2">
          <CalendarDays className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{dateRange}</span>
        </p>
        <p className="flex items-start gap-2">
          <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{location}</span>
        </p>
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line pt-3.5 text-[12px] text-muted">
        <span className="inline-flex items-baseline gap-1.5">
          <strong className="font-display text-[21px] font-semibold leading-none text-fg tnum">
            {competition.eventCount ?? 0}
          </strong>
          nomor
        </span>
        <span className="inline-flex items-baseline gap-1.5">
          <strong className="font-display text-[21px] font-semibold leading-none text-fg tnum">
            {competition.athleteCount ?? 0}
          </strong>
          atlet
        </span>
        <span className="ml-auto text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-strong transition-colors group-hover:text-fg">
          Buka
        </span>
      </div>
    </Link>
  );
}
