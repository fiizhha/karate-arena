import clsx from 'clsx';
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

export function CompetitionCard({ competition, index = 0 }: { competition: Competition; index?: number }) {
  const status = STATUS[competition.status] ?? { label: competition.status, tone: 'neutral' as const };
  const accent = ['bg-aka', 'bg-ao', 'bg-gold'][index % 3];

  return (
    <Link
      to={`/kompetisi/${competition.id}`}
      className="group card-surface relative overflow-hidden p-5 transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_24px_50px_-30px_rgba(15,23,42,0.4)]"
    >
      <span className={clsx('absolute inset-x-0 top-0 h-1', accent)} />
      <div className="flex items-start justify-between gap-3">
        <Badge tone={status.tone}>{status.label}</Badge>
        <span className="grid size-8 place-items-center rounded-full border border-line bg-[#fbfaf6] text-slate-400 transition group-hover:border-ink group-hover:bg-ink group-hover:text-white">
          <ArrowUpRight className="size-4" />
        </span>
      </div>

      <h3 className="mt-4 line-clamp-2 font-display text-[23px] font-semibold uppercase leading-[1.02] tracking-wide text-ink">
        {competition.name}
      </h3>

      <div className="mt-3 space-y-1.5 text-[11.5px] text-slate-500">
        <p className="flex items-center gap-2">
          <CalendarDays className="size-3.5 text-slate-400" />
          {formatDate(competition.startDate)}
          {competition.endDate && competition.endDate !== competition.startDate
            ? ` — ${formatDate(competition.endDate)}`
            : ''}
        </p>
        <p className="flex items-center gap-2">
          <MapPin className="size-3.5 text-slate-400" />
          <span className="truncate">
            {[competition.venue, competition.city].filter(Boolean).join(', ') || 'Lokasi belum diisi'}
          </span>
        </p>
      </div>

      <div className="mt-4 flex items-center gap-4 border-t border-line pt-3.5 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="font-display text-lg font-semibold text-ink">{competition.eventCount ?? 0}</span>
          nomor
        </span>
        <span className="h-4 w-px bg-line" />
        <span className="inline-flex items-center gap-1.5">
          <Users className="size-3.5 text-slate-400" />
          <span className="font-display text-lg font-semibold text-ink">
            {competition.athleteCount ?? 0}
          </span>
          atlet
        </span>
        <span className="ml-auto text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
          Buka →
        </span>
      </div>
    </Link>
  );
}
