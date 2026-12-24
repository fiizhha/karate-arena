import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Search, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDate } from '@karate/core';
import { api } from '../lib/api';
import type { Competition } from '../lib/types';
import { EmptyState, Input, LoadingPanel, PageHeader } from '../components/ui';
import { EventStatusBadge } from '../components/StatusBadge';

export function AthletesDirectoryPage() {
  const [search, setSearch] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['competitions'],
    queryFn: () => api<{ competitions: Competition[] }>('/competitions'),
  });
  const competitions = data?.competitions ?? [];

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
    <div className="space-y-7">
      <PageHeader
        back={
          <Link
            to="/"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md text-[12.5px] font-semibold text-muted transition-colors hover:text-fg"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" /> Dashboard
          </Link>
        }
        title="Database atlet"
        description="Atlet tersimpan per kompetisi. Pilih kompetisi untuk mengelola data atlet, kontingen, dan pendaftaran nomor."
      />

      <div className="panel-flat flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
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
        <div className="flex min-h-11 items-center gap-2.5 rounded-[10px] border border-line bg-surface-2 px-3.5 sm:min-w-[210px]">
          <Users className="size-4 shrink-0 text-ao-text" aria-hidden="true" />
          <span className="text-[15px] font-semibold text-fg tnum">{totalAthletes}</span>
          <span className="text-[12px] text-muted">atlet terdaftar</span>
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
              ? 'Buat kompetisi terlebih dahulu, lalu tambahkan atau impor atlet.'
              : 'Coba kata kunci lain untuk menemukan kompetisi.'
          }
        />
      ) : (
        <>
          <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">
            {filtered.length} kompetisi
          </p>
          <ul className="grid gap-3">
            {filtered.map((competition) => (
              <li key={competition.id}>
                <Link
                  to={`/kompetisi/${competition.id}?tab=peserta`}
                  className="card-surface group grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 p-4 transition-[border-color,transform] duration-200 ease-out hover:-translate-y-0.5 hover:border-line-strong sm:grid-cols-[96px_minmax(0,1fr)_auto] sm:p-5"
                >
                  <span className="hidden flex-col border-r border-line pr-5 sm:flex">
                    <span className="font-display text-[40px] font-semibold leading-none text-fg tnum">
                      {competition.athleteCount ?? 0}
                    </span>
                    <span className="mt-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                      atlet
                    </span>
                  </span>

                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <EventStatusBadge status={competition.status} />
                      <span className="text-[11.5px] text-muted">{formatDate(competition.startDate)}</span>
                      <span className="text-[11.5px] text-muted sm:hidden">
                        · {competition.athleteCount ?? 0} atlet
                      </span>
                    </span>
                    <span className="mt-2 block break-words font-display text-[25px] font-semibold uppercase leading-[1.05] text-fg">
                      {competition.name}
                    </span>
                    <span className="mt-1 block break-words text-[12.5px] text-muted">
                      {competition.venue ?? 'Venue belum diisi'} · {competition.city ?? 'Kota belum diisi'}
                      <span className="hidden sm:inline"> · {competition.eventCount ?? 0} nomor</span>
                    </span>
                  </span>

                  <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-line bg-surface-2 text-muted transition-colors duration-150 group-hover:border-ink group-hover:bg-ink group-hover:text-white">
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
