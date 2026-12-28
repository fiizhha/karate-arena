import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Search, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDate } from '@karate/core';
import { api } from '../lib/api';
import { NO_COMPETITION_ACCESS_MESSAGE } from '../lib/labels';
import type { CompetitionListResponse } from '../lib/types';
import { EmptyState, Input, LoadingPanel, PageHeader } from '../components/ui';
import { EventStatusBadge } from '../components/StatusBadge';

export function AthletesDirectoryPage() {
  const [search, setSearch] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['competitions'],
    queryFn: () => api<CompetitionListResponse>('/competitions'),
  });
  const competitions = data?.competitions ?? [];
  const canCreateCompetition = data?.canCreateCompetition ?? false;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return competitions;
    return competitions.filter(
      (competition) =>
        competition.name.toLowerCase().includes(term) ||
        (competition.city ?? '').toLowerCase().includes(term),
    );
  }, [competitions, search]);

  const totalAthletes = competitions.reduce(
    (sum, competition) => sum + (competition.athleteCount ?? 0),
    0,
  );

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
        title="Database atlet"
        description="Atlet tersimpan per kompetisi. Pilih kompetisi untuk mengelola data atlet, kontingen, dan pendaftaran nomor."
      />

      <div className="filter-bar">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari kompetisi..."
            className="pl-10"
            aria-label="Cari kompetisi"
          />
        </div>
        <div className="flex min-h-11 items-center justify-between gap-2.5 border border-line bg-surface-2 px-3.5 sm:min-w-[230px] sm:justify-start">
          <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
            <Users className="size-3.5 shrink-0 text-ao-text" aria-hidden="true" />
            Total atlet
          </span>
          <span className="font-display text-[22px] font-semibold leading-none text-fg tnum">
            {totalAthletes}
          </span>
        </div>
      </div>

      {isLoading ? (
        <LoadingPanel label="Memuat database atlet" rows={3} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={competitions.length === 0 ? 'Belum ada kompetisi' : 'Kompetisi tidak ditemukan'}
          description={
            competitions.length === 0
              ? canCreateCompetition
                ? 'Buat kompetisi terlebih dahulu, lalu tambahkan atau impor atlet.'
                : NO_COMPETITION_ACCESS_MESSAGE
              : 'Coba kata kunci lain untuk menemukan kompetisi.'
          }
        />
      ) : (
        <>
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted tnum">
            {filtered.length} kompetisi
          </p>
          <ul className="card-surface divide-y divide-line overflow-hidden">
            {filtered.map((competition) => (
              <li key={competition.id}>
                <Link
                  to={`/kompetisi/${competition.id}?tab=peserta`}
                  className="group flex min-w-0 items-center gap-4 px-4 py-3.5 transition-colors hover:bg-surface-2 sm:gap-5 sm:px-5"
                >
                  <span className="hidden w-[74px] shrink-0 flex-col border-r border-line pr-4 sm:flex">
                    <span className="font-display text-[34px] font-semibold leading-none text-fg tnum">
                      {competition.athleteCount ?? 0}
                    </span>
                    <span className="mt-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                      atlet
                    </span>
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <EventStatusBadge status={competition.status} />
                      <span className="text-[12px] text-muted">{formatDate(competition.startDate)}</span>
                      <span className="text-[12px] text-muted sm:hidden">
                        · {competition.athleteCount ?? 0} atlet
                      </span>
                    </span>
                    <span className="mt-1.5 block break-words font-display text-[21px] font-semibold uppercase leading-[1.06] text-fg">
                      {competition.name}
                    </span>
                    <span className="mt-1 block break-words text-[12px] leading-snug text-muted">
                      {competition.venue ?? 'Venue belum diisi'} · {competition.city ?? 'Kota belum diisi'}
                      <span className="hidden sm:inline"> · {competition.eventCount ?? 0} nomor</span>
                    </span>
                  </span>

                  <ChevronRight
                    className="size-4 shrink-0 text-faint transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-fg"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
