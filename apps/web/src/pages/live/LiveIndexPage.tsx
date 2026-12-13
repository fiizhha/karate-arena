import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  MapPin,
  Radio,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDate } from '@karate/core';
import { api } from '../../lib/api';
import type { PublicCompetition } from '../../lib/types';
import { Brand } from '../../components/Brand';
import { buttonClass, Spinner } from '../../components/ui';

export function LiveIndexPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['public-competitions'],
    queryFn: () => api<{ competitions: PublicCompetition[] }>('/public/competitions'),
    staleTime: 30_000,
  });
  const competitions = data?.competitions ?? [];

  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <header className="border-b border-white/10 bg-ink text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/live" aria-label="Tatami Arena">
            <Brand compact />
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-300 sm:inline-flex">
              <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />
              Live
            </span>
            <Link to="/login" className="text-[11px] font-semibold text-white/60 hover:text-white">
              Masuk panitia
            </Link>
          </div>
        </div>
      </header>

      <section className="corner-marks relative overflow-hidden bg-ink pb-16 pt-12 text-white">
        <div className="absolute inset-0 texture-weave opacity-90" />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
          <p className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/65">
            <Radio className="size-3 text-aka" />
            Tatami Arena Live
          </p>
          <h1 className="display-title mt-5 max-w-3xl text-5xl leading-[0.9] sm:text-6xl lg:text-7xl">
            Turnamen karate,
            <br />
            <span className="text-white/40">langsung dari tatami.</span>
          </h1>
          <p className="mt-5 max-w-xl text-[14px] leading-relaxed text-white/55">
            Ikuti bagan, jadwal pertandingan, dan hasil setiap nomor secara langsung. Tidak perlu
            akun — cukup pilih turnamen di bawah.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            {[
              { icon: Trophy, label: 'Bagan & hasil resmi' },
              { icon: Radio, label: 'Skor pertandingan live' },
              { icon: ShieldCheck, label: 'Diperbarui panitia' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <span
                  key={item.label}
                  className="inline-flex items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-[10.5px] font-semibold text-white/60"
                >
                  <Icon className="size-3.5 text-gold" />
                  {item.label}
                </span>
              );
            })}
          </div>
        </div>
      </section>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-8 sm:px-6">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Turnamen tersedia</p>
            <h2 className="font-display text-3xl font-semibold uppercase tracking-wide text-ink">
              Pilih kompetisi
            </h2>
          </div>
          <span className="text-[11px] text-slate-500">
            {competitions.length} kompetisi terdaftar
          </span>
        </div>

        {isLoading ? (
          <div className="grid place-items-center rounded-3xl border border-line bg-white py-24">
            <Spinner className="size-8" />
          </div>
        ) : competitions.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-line bg-white/70 px-6 py-16 text-center">
            <Trophy className="mx-auto size-8 text-slate-300" />
            <h3 className="mt-3 font-display text-2xl font-semibold uppercase tracking-wide text-ink">
              Belum ada turnamen
            </h3>
            <p className="mt-1 text-[12px] text-slate-500">
              Halaman live akan muncul setelah panitia menerbitkan bagan pertama.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {competitions.map((competition, index) => (
              <Link
                key={competition.id}
                to={`/live/${competition.slug}`}
                className="group relative overflow-hidden rounded-2xl border border-line bg-white p-5 shadow-[0_18px_40px_-34px_rgba(13,18,24,0.4)] transition-[border-color,transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_22px_44px_-32px_rgba(13,18,24,0.38)]"
              >
                <span
                  className={clsxAccent(index)}
                  aria-hidden="true"
                />
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-emerald-700 ring-1 ring-emerald-200">
                      <span className="size-1.5 rounded-full bg-emerald-500" />
                      {competition.status === 'running' ? 'Sedang berlangsung' : 'Live page'}
                    </span>
                    <h3 className="mt-2.5 line-clamp-2 font-display text-[27px] font-semibold uppercase leading-[1.02] tracking-[0.015em] text-ink">
                      {competition.name}
                    </h3>
                    <div className="mt-2 space-y-1 text-[11px] text-slate-500">
                      <p className="flex items-center gap-1.5">
                        <CalendarDays className="size-3.5 text-slate-400" />
                        {formatDate(competition.startDate)}
                        {competition.endDate && competition.endDate !== competition.startDate
                          ? ` — ${formatDate(competition.endDate)}`
                          : ''}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <MapPin className="size-3.5 text-slate-400" />
                        <span className="truncate">
                          {[competition.venue, competition.city].filter(Boolean).join(', ') ||
                            'Lokasi belum diisi'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <span className="grid size-9 shrink-0 place-items-center rounded-md border border-line bg-paper-soft text-slate-400 transition-colors duration-150 group-hover:border-ink group-hover:bg-ink group-hover:text-white">
                    <ArrowRight className="size-4" />
                  </span>
                </div>
                <div className="mt-4 flex items-center gap-4 border-t border-line pt-3 text-[10.5px] text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Trophy className="size-3.5 text-gold" />
                    <strong className="font-display text-base text-ink tnum">
                      {competition.eventCount}
                    </strong>{' '}
                    nomor
                  </span>
                  <span className="h-3.5 w-px bg-line" />
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="size-3.5 text-slate-400" />
                    <strong className="font-display text-base text-ink tnum">
                      {competition.athleteCount}
                    </strong>{' '}
                    atlet
                  </span>
                  <span className="ml-auto text-[9.5px] font-bold uppercase tracking-[0.14em] text-ink">
                    Tonton →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white/60 px-5 py-4">
          <p className="text-[11px] leading-relaxed text-slate-500">
            Ingin menampilkan turnamen Anda di sini?{' '}
            <Link to="/login" className="font-semibold text-ink hover:text-aka">
              Masuk ke ruang panitia
            </Link>{' '}
            untuk membuat kompetisi.
          </p>
          <Link to="/login" className={buttonClass('secondary', 'sm')}>
            Ruang panitia
          </Link>
        </div>
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-[10.5px] text-slate-400 sm:px-6">
          <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-[0.16em]">
            <Trophy className="size-3.5 text-gold" /> Tatami Arena
          </span>
          <span>Papan skor & manajemen turnamen karate</span>
        </div>
      </footer>
    </div>
  );
}

function clsxAccent(index: number): string {
  const colors = ['bg-aka', 'bg-ao', 'bg-gold'];
  return `absolute inset-x-0 top-0 h-1 ${colors[index % colors.length]}`;
}
