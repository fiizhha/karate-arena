import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Plus, Search, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import type { Competition } from '../lib/types';
import { CompetitionCard } from '../components/CompetitionCard';
import { Button, EmptyState, Input, LoadingPanel, PageHeader, Select } from '../components/ui';
import { CreateCompetitionButton } from '../components/CreateCompetitionButton';

const STATUS_FILTERS = [
  { value: 'all', label: 'Semua status' },
  { value: 'draft', label: 'Draf' },
  { value: 'open', label: 'Pendaftaran' },
  { value: 'running', label: 'Berjalan' },
  { value: 'completed', label: 'Selesai' },
];

export function CompetitionsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');

  const { data, isLoading } = useQuery({
    queryKey: ['competitions'],
    queryFn: () => api<{ competitions: Competition[] }>('/competitions'),
  });

  const competitions = data?.competitions ?? [];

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
        title="Daftar kompetisi"
        description="Semua turnamen yang dikelola di arena ini. Buka workspace untuk mengatur nomor, peserta, bagan, dan hasil."
        actions={<CreateCompetitionButton />}
      />

      <div className="panel-flat flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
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
              ? 'Buat kompetisi pertama, lalu impor peserta dari Google Sheets atau Excel.'
              : 'Coba kata kunci lain atau ubah filter status.'
          }
          action={
            competitions.length === 0 ? (
              <CreateCompetitionButton />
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
            <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">
              {filtered.length} kompetisi{hasFilter ? ` dari ${competitions.length}` : ''}
            </p>
            {hasFilter ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-9 items-center rounded-md px-2 text-[12px] font-semibold text-aka-text transition-colors hover:text-aka-ink"
              >
                Bersihkan filter
              </button>
            ) : null}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((competition, index) => (
              <CompetitionCard key={competition.id} competition={competition} index={index} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
