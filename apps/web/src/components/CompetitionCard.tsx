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
      className="group card-surface relative overflow-hidden p-5 transition-[border-color,transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_20px_44px_-30px_rgba(13,18,24,0.38)]"
    >
      <span className={clsx('absolute inset-x-0 top-0 h-1', accent)} />
      <div className="flex items-start justify-between gap-3">
        <Badge tone={status.tone}>{status.label}</Badge>
        <span className="grid size-8 place-items-center rounded-md border border-line bg-paper-soft text-slate-400 transition-colors duration-150 group-hover:border-ink group-hover:bg-ink group-hover:text-white">
          <ArrowUpRight className="size-4" />
        </span>
      </div>

      <h3 className="mt-4 break-words font-display text-[24px] font-semibold uppercase leading-[1.02] tracking-[0.015em] text-ink">
        {competition.name}
      </h3>

      <div className="mt-3 space-y-1.5 text-[11.5px] text-slate-500">
        <p className="flex items-start gap-2">
          <CalendarDays className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
          <span className="min-w-0 break-words">
            {formatDate(competition.startDate)}
            {competition.endDate && competition.endDate !== competition.startDate
              ? ` — ${formatDate(competition.endDate)}`
              : ''}
          </span>
        </p>
        <p className="flex items-start gap-2">
          <MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
          <span className="min-w-0 break-words">
            {[competition.venue, competition.city].filter(Boolean).join(', ') || 'Lokasi belum diisi'}
          </span>
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3.5 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="font-display text-lg font-semibold text-ink tnum">
            {competition.eventCount ?? 0}
          </span>
          nomor
        </span>
        <span className="h-4 w-px bg-line" />
        <span className="inline-flex items-center gap-1.5">
          <Users className="size-3.5 text-slate-400" />
          <span className="font-display text-lg font-semibold text-ink tnum">
            {competition.athleteCount ?? 0}
          </span>
          atlet
        </span>
        <span className="ml-auto text-[9.5px] font-bold uppercase tracking-[0.14em] text-slate-400 transition-colors duration-150 group-hover:text-ink">
          Buka →
        </span>
      </div>
    </Link>
  );
}
