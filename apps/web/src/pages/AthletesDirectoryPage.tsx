import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Search, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDate } from '@karate/core';
import { api } from '../lib/api';
import type { Competition } from '../lib/types';
import { Avatar, Badge, Card, EmptyState, Input, PageHeader, Spinner } from '../components/ui';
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
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-ink"
          >
            <ArrowLeft className="size-3.5" /> Dashboard
          </Link>
        }
        title="Database atlet"
        description="Atlet tersimpan per kompetisi. Pilih kompetisi untuk mengelola data atlet, kontingen, dan pendaftaran nomor."
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative min-w-0 flex-1 basis-full sm:basis-auto sm:min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari kompetisi..."
            className="pl-9"
          />
        </div>
        <Badge tone="blue" className="self-start sm:self-auto">
          <Users className="size-3" /> {totalAthletes} atlet terdaftar
        </Badge>
      </div>

      {isLoading ? (
        <div className="grid place-items-center rounded-2xl border border-line bg-white/60 py-24">
          <Spinner className="size-8" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Belum ada kompetisi"
          description="Buat kompetisi terlebih dahulu, lalu tambahkan atau impor atlet."
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {filtered.map((competition) => (
            <Card key={competition.id} className="min-w-0 p-4 transition hover:border-line-strong">
              <Link
                to={`/kompetisi/${competition.id}?tab=peserta`}
                className="group flex min-w-0 items-start gap-3"
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ink text-white">
                  <Users className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <EventStatusBadge status={competition.status} />
                    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                      {formatDate(competition.startDate)}
                    </span>
                  </span>
                  <span className="mt-1 block break-words font-display text-xl font-semibold uppercase tracking-wide text-ink">
                    {competition.name}
                  </span>
                  <span className="mt-0.5 block break-words text-[11px] text-slate-500">
                    {competition.venue ?? 'Venue belum diisi'} • {competition.city ?? '—'}
                  </span>
                  <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                    <span>
                      <strong className="font-display text-base text-ink">
                        {competition.athleteCount ?? 0}
                      </strong>{' '}
                      atlet
                    </span>
                    <span>
                      <strong className="font-display text-base text-ink">
                        {competition.eventCount ?? 0}
                      </strong>{' '}
                      nomor
                    </span>
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2 self-center">
                  <span className="hidden sm:flex -space-x-2">
                    {['A', 'B', 'C'].map((letter) => (
                      <Avatar key={letter} name={letter} size="sm" />
                    ))}
                  </span>
                  <ChevronRight className="size-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-ink" />
                </span>
              </Link>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
