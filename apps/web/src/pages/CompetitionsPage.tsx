import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Plus, Search, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import type { Competition } from '../lib/types';
import { CompetitionCard } from '../components/CompetitionCard';
import { Button, EmptyState, Input, PageHeader, Select, Spinner } from '../components/ui';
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
        title="Daftar kompetisi"
        description="Semua turnamen yang dikelola di arena ini. Buka workspace untuk mengatur nomor, peserta, bagan, dan hasil."
        actions={<CreateCompetitionButton />}
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative min-w-0 flex-1 basis-full sm:basis-auto">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nama kompetisi, kota, atau venue..."
            className="pl-9"
          />
        </div>
        <Select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="w-full sm:w-auto sm:min-w-[170px]"
        >
          {STATUS_FILTERS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </Select>
      </div>

      {isLoading ? (
        <div className="grid place-items-center rounded-2xl border border-line bg-white/60 py-24">
          <Spinner className="size-8" />
        </div>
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
              <Button variant="secondary" onClick={() => { setSearch(''); setStatus('all'); }}>
                Bersihkan filter
              </Button>
            )
          }
        />
      ) : (
        <>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            {filtered.length} kompetisi
          </p>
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
