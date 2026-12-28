import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Search, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDate } from '@karate/core';
import { api } from '../lib/api';
import { NO_COMPETITION_ACCESS_MESSAGE } from '../lib/labels';
import type { Competition, CompetitionListResponse } from '../lib/types';
import { Badge, Button, EmptyState, Input, LoadingPanel, PageHeader, Select } from '../components/ui';
import { CreateCompetitionButton } from '../components/CreateCompetitionButton';

const STATUS_FILTERS = [
  { value: 'all', label: 'Semua status' },
  { value: 'draft', label: 'Draf' },
  { value: 'open', label: 'Pendaftaran' },
  { value: 'running', label: 'Berjalan' },
  { value: 'completed', label: 'Selesai' },
];

const STATUS: Record<string, { label: string; tone: 'neutral' | 'blue' | 'green' | 'amber' | 'ink' }> = {
  draft: { label: 'Draf', tone: 'neutral' },
  open: { label: 'Pendaftaran', tone: 'blue' },
  running: { label: 'Berjalan', tone: 'amber' },
  completed: { label: 'Selesai', tone: 'green' },
};

function dateRange(competition: Competition): string {
  if (!competition.startDate) return 'Tanggal belum diisi';
  if (competition.endDate && competition.endDate !== competition.startDate) {
    return `${formatDate(competition.startDate)} – ${formatDate(competition.endDate)}`;
  }
  return formatDate(competition.startDate);
}

export function CompetitionsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');

  const { data, isLoading } = useQuery({
    queryKey: ['competitions'],
    queryFn: () => api<CompetitionListResponse>('/competitions'),
  });

  const competitions = data?.competitions ?? [];
  const canCreateCompetition = data?.canCreateCompetition ?? false;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return competitions.filter((competition) => {
      if (status !== 'all' && competition.status !== status) return false;
      if (!term) return true;
      return (
        competition.name.toLowerCase().includes(term) ||
        (competition.city ?? '').toLowerCase().includes(term) ||
        (competition.venue ?? '').toLowerCase().includes(term)
      );
    });
  }, [competitions, search, status]);

  const hasFilter = search.trim().length > 0 || status !== 'all';
  const resetFilters = () => {
    setSearch('');
    setStatus('all');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        back={
          <Link
            to="/"
            className="inline-flex min-h-9 items-center gap-1.5 text-[12.5px] font-semibold text-muted transition-colors hover:text-fg"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" /> Dashboard
          </Link>
        }
        title="Daftar kompetisi"
        description="Semua turnamen yang dikelola di arena ini. Buka workspace untuk mengatur nomor, peserta, bagan, dan hasil."
        actions={canCreateCompetition ? <CreateCompetitionButton /> : undefined}
      />

      <div className="filter-bar">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nama kompetisi, kota, atau venue..."
            className="pl-10"
            aria-label="Cari kompetisi"
          />
        </div>
        <Select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="w-full sm:w-[190px]"
          aria-label="Filter status kompetisi"
        >
          {STATUS_FILTERS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </Select>
      </div>

      {isLoading ? (
        <LoadingPanel label="Memuat daftar kompetisi" rows={3} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title={competitions.length === 0 ? 'Belum ada kompetisi' : 'Tidak ada hasil'}
          description={
            competitions.length === 0
              ? canCreateCompetition
                ? 'Buat kompetisi pertama, lalu impor peserta dari Google Sheets atau Excel.'
                : NO_COMPETITION_ACCESS_MESSAGE
              : 'Coba kata kunci lain atau ubah filter status.'
          }
          action={
            competitions.length === 0 ? (
              canCreateCompetition ? (
                <CreateCompetitionButton />
              ) : undefined
            ) : (
              <Button variant="secondary" onClick={resetFilters}>
                Bersihkan filter
              </Button>
            )
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted tnum">
              {filtered.length} kompetisi{hasFilter ? ` dari ${competitions.length}` : ''}
            </p>
            {hasFilter ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-9 items-center px-2 text-[12px] font-semibold text-aka-text transition-colors hover:text-aka-ink"
              >
                Bersihkan filter
              </button>
            ) : null}
          </div>

          <ul className="card-surface divide-y divide-line overflow-hidden">
            {filtered.map((competition) => {
              const badge = STATUS[competition.status] ?? { label: competition.status, tone: 'neutral' as const };
              const location =
                [competition.venue, competition.city].filter(Boolean).join(', ') || 'Lokasi belum diisi';
              return (
                <li key={competition.id}>
                  <Link
                    to={`/kompetisi/${competition.id}`}
                    className="group flex min-w-0 flex-col gap-2 px-4 py-3.5 transition-colors hover:bg-surface-2 sm:grid sm:grid-cols-[112px_minmax(0,1fr)_128px_18px] sm:items-center sm:gap-4 sm:px-5"
                  >
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      {competition.myRole === 'admin' ? <Badge tone="blue">Dibagikan</Badge> : null}
                    </span>

                    <span className="min-w-0">
                      <span className="block break-words font-display text-[21px] font-semibold uppercase leading-[1.06] text-fg">
                        {competition.name}
                      </span>
                      <span className="mt-1 block break-words text-[12px] leading-snug text-muted">
                        {dateRange(competition)} · {location}
                      </span>
                    </span>

                    <span className="flex items-center gap-4 border-t border-line/70 pt-2.5 text-[12px] text-muted sm:justify-end sm:border-0 sm:pt-0">
                      <span className="inline-flex items-baseline gap-1.5">
                        <strong className="font-display text-[19px] font-semibold leading-none text-fg tnum">
                          {competition.eventCount ?? 0}
                        </strong>
                        nomor
                      </span>
                      <span className="inline-flex items-baseline gap-1.5">
                        <strong className="font-display text-[19px] font-semibold leading-none text-fg tnum">
                          {competition.athleteCount ?? 0}
                        </strong>
                        atlet
                      </span>
                    </span>

                    <ArrowRight
                      className="hidden size-4 shrink-0 text-faint transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-fg sm:block"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
