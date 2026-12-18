import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  ChevronRight,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MonitorPlay,
  Radio,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { Competition } from '../lib/types';
import { Brand } from './Brand';
import { ThemeToggle } from './ThemeToggle';
import { Avatar, buttonClass } from './ui';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/kompetisi', label: 'Kompetisi', icon: Trophy, end: false },
  { to: '/peserta', label: 'Database Atlet', icon: Users, end: false },
  { to: '/akun', label: 'Akun & Password', icon: KeyRound, end: false },
  { to: '/live', label: 'Live Publik', icon: Radio, end: false, external: true },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { data } = useQuery({
    queryKey: ['competitions'],
    queryFn: () => api<{ competitions: Competition[] }>('/competitions'),
    staleTime: 30_000,
  });
  const competitions = data?.competitions?.slice(0, 4) ?? [];

  return (
    <div className="flex h-full flex-col">
      <div className="mb-5 border-b border-white/5 px-5 pb-5 pt-6">
        <Link to="/" onClick={onNavigate} aria-label="Tatami Arena">
          <Brand />
        </Link>
      </div>

      <nav className="space-y-0.5 px-3">
        {NAV.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                clsx(
                  'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[12.5px] font-semibold tracking-[0.01em] transition-colors duration-150',
                  isActive
                    ? 'bg-white/[0.07] text-white'
                    : 'text-white/55 hover:bg-white/[0.04] hover:text-white',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={clsx(
                      'absolute left-0 top-1/2 h-5 w-[2px] -translate-y-1/2 bg-aka transition-opacity duration-150',
                      isActive ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                  <Icon className="size-[17px]" />
                  <span className="flex-1">{item.label}</span>
                  {item.external ? (
                    <ChevronRight className="size-3.5 text-white/25" />
                  ) : null}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="mx-5 my-5 h-px bg-white/10" />

      <div className="min-h-0 flex-1 overflow-y-auto px-3 scrollbar-thin">
        <p className="px-3 pb-2 text-[9.5px] font-bold uppercase tracking-[0.22em] text-white/30">
          Kompetisi
        </p>
        {competitions.length === 0 ? (
          <p className="px-3 text-[11px] leading-relaxed text-white/40">
            Belum ada kompetisi. Buat kompetisi pertama Anda.
          </p>
        ) : (
          <div className="space-y-0.5">
            {competitions.map((competition) => (
              <Link
                key={competition.id}
                to={`/kompetisi/${competition.id}`}
                onClick={onNavigate}
                className="group flex items-start gap-2.5 rounded-md px-3 py-2 text-white/50 transition-colors duration-150 hover:bg-white/[0.04] hover:text-white"
              >
                <span className="mt-1.5 size-1 shrink-0 bg-aka/80" />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-[11px] font-semibold leading-tight">
                    {competition.name}
                  </span>
                  <span className="mt-0.5 block text-[9px] uppercase tracking-[0.12em] text-white/30 tnum">
                    {competition.eventCount ?? 0} nomor • {competition.athleteCount ?? 0} atlet
                  </span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2 p-3">
        <Link
          to="/live"
          onClick={onNavigate}
          className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[11px] text-white/65 transition-colors duration-150 hover:bg-white/[0.06] hover:text-white"
        >
          <MonitorPlay className="size-4 text-aka" />
          <span className="flex-1">
            <span className="block font-semibold">Tampilan Live</span>
            <span className="text-[9px] uppercase tracking-[0.1em] text-white/35">
              Buka untuk penonton
            </span>
          </span>
          <ChevronRight className="size-3.5" />
        </Link>

        {user ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.03] p-2.5">
            <Avatar name={user.name} size="sm" />
            <Link
              to="/akun"
              onClick={onNavigate}
              className="min-w-0 flex-1 rounded-lg outline-none transition hover:opacity-80 focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <p className="break-words text-[11.5px] font-semibold leading-tight text-white">
                {user.name}
              </p>
              <p className="break-words text-[9.5px] uppercase tracking-wider text-white/35">
                {user.role === 'admin' ? 'Administrator' : 'Operator'}
              </p>
            </Link>
            <Link
              to="/akun"
              onClick={onNavigate}
              className="rounded-lg p-1.5 text-white/40 transition hover:bg-white/10 hover:text-white"
              aria-label="Ganti password"
              title="Ganti password"
            >
              <KeyRound className="size-4" />
            </Link>
            <button
              type="button"
              onClick={() => {
                void logout().then(() => navigate('/login'));
              }}
              className="rounded-lg p-1.5 text-white/40 transition hover:bg-white/10 hover:text-white"
              aria-label="Keluar"
              title="Keluar"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function AppShell() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-dvh lg:flex">
      <aside className="texture-weave fixed inset-y-0 left-0 z-40 hidden w-[258px] border-r border-white/[0.06] bg-ink lg:block">
        <SidebarContent />
      </aside>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 animate-fade bg-ink/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <aside className="texture-weave relative h-full w-[min(86vw,280px)] animate-rise border-r border-white/10 bg-ink shadow-2xl">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute right-3 top-3 z-10 rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white"
              aria-label="Tutup menu"
            >
              <X className="size-5" />
            </button>
            <SidebarContent onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      ) : null}

      <div className="min-w-0 flex-1 lg:pl-[258px]">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line/80 bg-paper/90 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-md border border-line bg-white p-2 text-slate-600 lg:hidden"
            aria-label="Buka menu"
          >
            <Menu className="size-5" />
          </button>
          <div className="hidden items-center gap-2 text-[11.5px] text-slate-500 sm:flex">
            <span className="font-semibold uppercase tracking-[0.08em] text-ink">Ruang kerja</span>
            <ChevronRight className="size-3.5 text-slate-300" />
            <span>Manajemen turnamen</span>
          </div>
          <div className="flex-1" />
          <Link to="/live" className={buttonClass('secondary', 'sm', 'hidden sm:inline-flex')}>
            <Radio className="size-3.5 text-aka" />
            Live publik
          </Link>
          <span className="hidden items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-emerald-700 sm:inline-flex">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            Sistem aktif
          </span>
          <ThemeToggle />
          <Link
            to="/kompetisi"
            className="rounded-md p-1.5 transition-colors duration-150 hover:bg-white"
            aria-label="Daftar kompetisi"
          >
            <CalendarDays className="size-5 text-slate-500" />
          </Link>
        </header>

        <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div key={location.pathname} className="animate-rise">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
