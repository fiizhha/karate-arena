import { ArrowUpRight, CalendarDays, MapPin, Users } from 'lucide-react';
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
      className="card-surface group flex min-w-0 flex-col p-5 transition-[border-color,transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:border-line-strong"
    >
      <div className="flex items-center justify-between gap-3">
        <Badge tone={status.tone}>{status.label}</Badge>
        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-line bg-surface-2 text-muted transition-colors duration-150 group-hover:border-ink group-hover:bg-ink group-hover:text-white">
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </span>
      </div>

      <h3 className="mt-4 break-words font-display text-[27px] font-semibold uppercase leading-[1.02] text-fg">
        {competition.name}
      </h3>

      <div className="mt-3 grid gap-1.5 pb-5 text-[12.5px] leading-snug text-muted">
        <p className="flex items-start gap-2">
          <CalendarDays className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{dateRange}</span>
        </p>
        <p className="flex items-start gap-2">
          <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{location}</span>
        </p>
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-4 text-[12px] text-muted">
        <span className="inline-flex items-baseline gap-1.5">
          <strong className="font-display text-[22px] font-semibold leading-none text-fg tnum">
            {competition.eventCount ?? 0}
          </strong>
          nomor
        </span>
        <span className="inline-flex items-baseline gap-1.5">
          <strong className="font-display text-[22px] font-semibold leading-none text-fg tnum">
            {competition.athleteCount ?? 0}
          </strong>
          <Users className="size-3.5 self-center" aria-hidden="true" />
          atlet
        </span>
        <span className="ml-auto text-[11.5px] font-semibold text-muted-strong transition-colors group-hover:text-fg">
          Buka
        </span>
      </div>
    </Link>
  );
}
