import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, MapPin, Radio, Trophy, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDate } from '@karate/core';
import { api } from '../../lib/api';
import type { PublicCompetition } from '../../lib/types';
import { Brand } from '../../components/Brand';
import { ThemeToggle } from '../../components/ThemeToggle';
import { EmptyState, LoadingPanel } from '../../components/ui';

function statusLabel(status: string): string {
  if (status === 'running') return 'Sedang berlangsung';
  if (status === 'completed') return 'Selesai';
  return 'Live page';
}

export function LiveIndexPage() {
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
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="border-b border-white/10 bg-ink text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/live" aria-label="Tatami Arena" className="rounded-lg focus-visible:outline-white">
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

      <section className="bg-ink pb-12 pt-10 text-white sm:pb-16 sm:pt-14">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.65fr)] lg:items-end">
          <div className="min-w-0">
            <h1 className="display-title max-w-3xl text-[52px] leading-[0.88] sm:text-[76px] lg:text-[92px]">
              Turnamen karate,
              <br />
              <span className="text-white/40">langsung dari tatami.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-white/70">
              Ikuti bagan, jadwal pertandingan, dan hasil setiap nomor secara langsung. Tidak perlu
              akun — cukup pilih turnamen di bawah.
            </p>
          </div>

          <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-[14px] border border-white/12 bg-white/12 lg:grid-cols-1">
            {[
              { label: 'Sedang berlangsung', value: running },
              { label: 'Nomor pertandingan', value: totalEvents },
              { label: 'Atlet terdaftar', value: totalAthletes },
            ].map((item) => (
              <div key={item.label} className="bg-ink px-4 py-4 lg:flex lg:items-baseline lg:justify-between lg:gap-4 lg:px-5">
                <dt className="text-[10.5px] font-semibold uppercase leading-snug tracking-[0.1em] text-white/50">
                  {item.label}
                </dt>
                <dd className="mt-1.5 font-display text-[34px] font-semibold leading-none text-white tnum lg:mt-0 lg:text-[40px]">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-10 sm:px-6 sm:pt-12">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <h2 className="break-words font-display text-[32px] font-semibold uppercase leading-none tracking-[0.01em] text-fg sm:text-[38px]">
              Pilih kompetisi
            </h2>
            <p className="mt-2 text-[13px] text-muted">
              {isLoading ? 'Memuat daftar turnamen…' : `${competitions.length} kompetisi terdaftar`}
            </p>
          </div>
          <Link
            to="/login"
            className="inline-flex min-h-10 items-center gap-1.5 text-[12.5px] font-semibold text-muted transition-colors hover:text-fg"
          >
            Masuk sebagai panitia <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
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
          <ul className="overflow-hidden rounded-[16px] border border-line bg-surface">
            {competitions.map((competition, index) => (
              <li key={competition.id} className="border-b border-line last:border-b-0">
                <Link
                  to={`/live/${competition.slug}`}
                  className="group grid gap-4 px-4 py-5 transition-colors duration-150 hover:bg-surface-2 sm:px-6 sm:py-6 lg:grid-cols-[48px_minmax(0,1fr)_minmax(0,220px)_44px] lg:items-center"
                >
                  <span className="hidden font-display text-[22px] font-semibold leading-none text-faint tnum lg:block">
                    {String(index + 1).padStart(2, '0')}
                  </span>

                  <div className="min-w-0">
                    <span
                      className={
                        competition.status === 'running'
                          ? 'inline-flex items-center gap-1.5 rounded-full border border-jade-line bg-jade-soft px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-jade-ink'
                          : 'inline-flex items-center rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted-strong'
                      }
                    >
                      {competition.status === 'running' ? (
                        <Radio className="size-3" aria-hidden="true" />
                      ) : null}
                      {statusLabel(competition.status)}
                    </span>
                    <h3 className="mt-2.5 break-words font-display text-[30px] font-semibold uppercase leading-[1.02] text-fg sm:text-[34px]">
                      {competition.name}
                    </h3>
                    <div className="mt-2.5 grid gap-1.5 text-[12.5px] text-muted sm:grid-cols-2 sm:gap-x-6">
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

                  <div className="flex items-center gap-6 text-[12px] text-muted lg:justify-end">
                    <span className="inline-flex items-baseline gap-1.5">
                      <strong className="font-display text-[26px] font-semibold leading-none text-fg tnum">
                        {competition.eventCount}
                      </strong>
                      nomor
                    </span>
                    <span className="inline-flex items-baseline gap-1.5">
                      <Users className="size-3.5 self-center" aria-hidden="true" />
                      <strong className="font-display text-[26px] font-semibold leading-none text-fg tnum">
                        {competition.athleteCount}
                      </strong>
                      atlet
                    </span>
                  </div>

                  <span className="hidden size-11 items-center justify-center rounded-full border border-line-strong bg-surface text-muted transition-colors duration-150 group-hover:border-ink group-hover:bg-ink group-hover:text-white lg:inline-flex">
                    <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>

                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-fg lg:hidden">
                    Tonton sekarang <ArrowRight className="size-3.5" aria-hidden="true" />
                  </span>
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
    </div>
  );
}
