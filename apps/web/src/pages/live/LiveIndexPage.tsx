import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  MapPin,
  Moon,
  Radio,
  Sun,
  Trophy,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDate } from '@karate/core';
import { api } from '../../lib/api';
import { toggleTheme, useTheme } from '../../lib/theme';
import type { PublicCompetition } from '../../lib/types';
import { Brand } from '../../components/Brand';
import { BottomNav, BottomNavItem } from '../../components/BottomNav';
import { PullToRefresh } from '../../components/PullToRefresh';
import { ThemeToggle } from '../../components/ThemeToggle';
import { Badge, EmptyState, LoadingPanel } from '../../components/ui';

function statusLabel(status: string): string {
  if (status === 'running') return 'Sedang berlangsung';
  if (status === 'completed') return 'Selesai';
  return 'Live page';
}

export function LiveIndexPage() {
  const queryClient = useQueryClient();
  const theme = useTheme();
  const { data, isLoading } = useQuery({
    queryKey: ['public-competitions'],
    queryFn: () => api<{ competitions: PublicCompetition[] }>('/public/competitions'),
    staleTime: 30_000,
  });
  const competitions = data?.competitions ?? [];
  const running = competitions.filter((competition) => competition.status === 'running').length;
  const totalEvents = competitions.reduce((sum, competition) => sum + competition.eventCount, 0);
  const totalAthletes = competitions.reduce((sum, competition) => sum + competition.athleteCount, 0);

  return (
    <div className="flex min-h-dvh flex-col bg-canvas pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-0">
      <PullToRefresh onRefresh={() => queryClient.refetchQueries({ type: 'active' })} />
      <header
        className="border-b border-white/10 bg-ink text-white"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/live" aria-label="Tatami Arena" className="rounded-[4px] focus-visible:outline-white">
            <Brand compact />
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-jade-bright sm:inline-flex">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-jade-bright opacity-60" />
                <span className="relative inline-flex size-2 rounded-full bg-jade-bright" />
              </span>
              Live
            </span>
            <ThemeToggle tone="onDark" />
          </div>
        </div>
      </header>

      <section className="bg-ink pb-10 pt-9 text-white sm:pb-12 sm:pt-11">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.6fr)] lg:items-end lg:gap-12">
          <div className="min-w-0">
            <h1 className="display-title max-w-2xl text-[36px] leading-[0.94] sm:text-[46px] lg:text-[52px]">
              Turnamen karate,
              <br />
              <span className="text-white/40">langsung dari tatami.</span>
            </h1>
            <p className="mt-4 max-w-xl text-[13.5px] leading-relaxed text-white/70">
              Ikuti bagan, jadwal pertandingan, dan hasil setiap nomor secara langsung. Tidak perlu
              akun — cukup pilih turnamen di bawah.
            </p>
          </div>

          <dl className="grid grid-cols-3 border-t border-white/15 lg:grid-cols-1 lg:border-t-0 lg:border-l lg:border-white/15">
            {[
              { label: 'Sedang berlangsung', value: running },
              { label: 'Nomor pertandingan', value: totalEvents },
              { label: 'Atlet terdaftar', value: totalAthletes },
            ].map((item) => (
              <div
                key={item.label}
                className="flex flex-col gap-1.5 border-r border-white/10 px-3 py-3 last:border-r-0 sm:px-4 lg:flex-row lg:items-baseline lg:justify-between lg:gap-4 lg:border-r-0 lg:border-b lg:border-white/10 lg:px-0 lg:py-2.5 lg:pl-6"
              >
                <dt className="text-[11px] font-semibold uppercase leading-snug tracking-[0.1em] text-white/50">
                  {item.label}
                </dt>
                <dd className="font-display text-[28px] font-semibold leading-none text-white tnum lg:text-[30px]">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <main id="daftar-turnamen" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-9 sm:px-6 sm:pt-11">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-1.5 border-b border-line pb-3">
          <div className="min-w-0">
            <h2 className="break-words font-display text-[24px] font-semibold uppercase leading-none tracking-[0.02em] text-fg sm:text-[27px]">
              Pilih kompetisi
            </h2>
            <p className="mt-1.5 text-[12px] text-muted tnum">
              {isLoading ? 'Memuat daftar turnamen…' : `${competitions.length} kompetisi terdaftar`}
            </p>
          </div>
        </div>

        {isLoading ? (
          <LoadingPanel label="Memuat daftar turnamen" rows={3} />
        ) : competitions.length === 0 ? (
          <EmptyState
            icon={Trophy}
            title="Belum ada turnamen"
            description="Halaman live akan muncul setelah panitia menerbitkan bagan pertama."
          />
        ) : (
          <ul className="card-surface divide-y divide-line overflow-hidden">
            {competitions.map((competition, index) => (
              <li key={competition.id}>
                <Link
                  to={`/live/${competition.slug}`}
                  className="group grid gap-3 px-4 py-4 transition-colors duration-150 hover:bg-surface-2 sm:px-6 sm:py-5 lg:grid-cols-[40px_minmax(0,1fr)_minmax(0,210px)_24px] lg:items-center lg:gap-5"
                >
                  <span className="hidden font-display text-[20px] font-semibold leading-none text-faint tnum lg:block">
                    {String(index + 1).padStart(2, '0')}
                  </span>

                  <div className="min-w-0">
                    <Badge tone={competition.status === 'running' ? 'green' : 'neutral'}>
                      {competition.status === 'running' ? (
                        <span className="size-1.5 rounded-full bg-jade" aria-hidden="true" />
                      ) : null}
                      {statusLabel(competition.status)}
                    </Badge>
                    <h3 className="mt-2 break-words font-display text-[23px] font-semibold uppercase leading-[1.06] text-fg sm:text-[26px]">
                      {competition.name}
                    </h3>
                    <div className="mt-2 grid gap-1 text-[12px] leading-snug text-muted sm:grid-cols-2 sm:gap-x-6">
                      <p className="flex items-start gap-1.5">
                        <CalendarDays className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 break-words">
                          {formatDate(competition.startDate)}
                          {competition.endDate && competition.endDate !== competition.startDate
                            ? ` – ${formatDate(competition.endDate)}`
                            : ''}
                        </span>
                      </p>
                      <p className="flex items-start gap-1.5">
                        <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 break-words">
                          {[competition.venue, competition.city].filter(Boolean).join(', ') ||
                            'Lokasi belum diisi'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 border-t border-line/70 pt-2.5 text-[12px] text-muted lg:justify-end lg:border-0 lg:pt-0">
                    <span className="inline-flex items-baseline gap-1.5">
                      <strong className="font-display text-[23px] font-semibold leading-none text-fg tnum">
                        {competition.eventCount}
                      </strong>
                      nomor
                    </span>
                    <span className="inline-flex items-baseline gap-1.5">
                      <strong className="font-display text-[23px] font-semibold leading-none text-fg tnum">
                        {competition.athleteCount}
                      </strong>
                      atlet
                    </span>
                    <span className="ml-auto inline-flex items-center gap-1.5 text-[12px] font-semibold text-fg lg:hidden">
                      Tonton <ArrowRight className="size-3.5" aria-hidden="true" />
                    </span>
                  </div>

                  <ArrowRight
                    className="hidden size-4 text-faint transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-fg lg:block"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-[12px] text-muted sm:px-6">
          <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-[0.12em] text-fg">
            <Trophy className="size-4 text-gold-text" aria-hidden="true" /> Tatami Arena
          </span>
          <span>Papan skor & manajemen turnamen karate</span>
        </div>
      </footer>

      <BottomNav label="Navigasi live" className="md:hidden">
        <BottomNavItem to="/live" icon={Radio} label="Live" active ariaCurrent="page" />
        <BottomNavItem
          icon={Trophy}
          label="Turnamen"
          onClick={() =>
            document
              .getElementById('daftar-turnamen')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
        />
        <BottomNavItem
          icon={theme === 'dark' ? Sun : Moon}
          label={theme === 'dark' ? 'Terang' : 'Gelap'}
          onClick={toggleTheme}
          ariaLabel={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
        />
      </BottomNav>
    </div>
  );
}
