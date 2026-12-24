import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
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

function sectionLabel(pathname: string): string {
  if (pathname === '/') return 'Dashboard';
  if (pathname.startsWith('/kompetisi/') && pathname.endsWith('/import')) return 'Impor peserta';
  if (/^\/kompetisi\/[^/]+\/nomor\//.test(pathname)) return 'Nomor pertandingan';
  if (pathname.startsWith('/kompetisi/')) return 'Workspace kompetisi';
  if (pathname.startsWith('/kompetisi')) return 'Daftar kompetisi';
  if (pathname.startsWith('/peserta')) return 'Database atlet';
  if (pathname.startsWith('/akun')) return 'Akun & password';
  return 'Ruang kerja';
}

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
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-16 shrink-0 items-center border-b border-white/10 px-5 py-4">
        <Link
          to="/"
          onClick={onNavigate}
          aria-label="Tatami Arena"
          className="rounded-lg focus-visible:outline-white"
        >
          <Brand compact />
        </Link>
      </div>

      <nav aria-label="Navigasi utama" className="shrink-0 px-3 pb-2 pt-5">
        <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">
          Ruang kerja
        </p>
        <div className="space-y-1">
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
                    'group flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-[13px] font-semibold transition-colors duration-150',
                    isActive
                      ? 'bg-white/10 text-white'
                      : 'text-white/65 hover:bg-white/[0.05] hover:text-white',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={clsx('size-[18px] shrink-0 transition-colors', isActive ? 'text-aka-bright' : 'text-white/50')}
                      aria-hidden="true"
                    />
                    <span className="flex-1">{item.label}</span>
                    {item.external ? (
                      <ChevronRight className="size-3.5 text-white/35" aria-hidden="true" />
                    ) : null}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      <div className="mx-5 my-4 h-px shrink-0 bg-white/10" />

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2 scrollbar-thin">
        <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">
          Kompetisi terbaru
        </p>
        {competitions.length === 0 ? (
          <p className="px-3 text-[12px] leading-relaxed text-white/55">
            Belum ada kompetisi. Buat kompetisi pertama Anda.
          </p>
        ) : (
          <div className="space-y-0.5">
            {competitions.map((competition) => (
              <Link
                key={competition.id}
                to={`/kompetisi/${competition.id}`}
                onClick={onNavigate}
                className="group block rounded-[9px] px-3 py-2.5 text-white/70 transition-colors duration-150 hover:bg-white/[0.05] hover:text-white"
              >
                <span className="block break-words text-[12px] font-semibold leading-snug">
                  {competition.name}
                </span>
                <span className="mt-1 block text-[10.5px] tracking-[0.04em] text-white/45 tnum">
                  {competition.eventCount ?? 0} nomor · {competition.athleteCount ?? 0} atlet
                </span>
              </Link>
            ))}
            {competitions.length > 0 ? (
              <Link
                to="/kompetisi"
                onClick={onNavigate}
                className="mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-[12px] font-semibold text-white/55 transition-colors hover:text-white"
              >
                Semua kompetisi <ChevronRight className="size-3.5" aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        )}
      </div>

      <div className="shrink-0 space-y-2 border-t border-white/10 p-3">
        <Link
          to="/live"
          onClick={onNavigate}
          className="flex min-h-11 items-center gap-3 rounded-[10px] border border-white/10 bg-white/[0.04] px-3 py-2.5 text-white transition-colors duration-150 hover:bg-white/[0.08]"
        >
          <MonitorPlay className="size-[18px] shrink-0 text-aka-bright" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-[12.5px] font-semibold">Tampilan Live</span>
            <span className="block text-[10.5px] text-white/50">Buka untuk penonton</span>
          </span>
          <ChevronRight className="size-4 text-white/40" aria-hidden="true" />
        </Link>

        {user ? (
          <div className="flex items-center gap-2 rounded-[10px] px-1 py-1">
            <Link
              to="/akun"
              onClick={onNavigate}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-white/[0.05]"
            >
              <Avatar name={user.name} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[12px] font-semibold leading-tight text-white">
                  {user.name}
                </span>
                <span className="mt-0.5 block text-[10px] uppercase tracking-[0.1em] text-white/50">
                  {user.role === 'admin' ? 'Administrator' : 'Operator'}
                </span>
              </span>
            </Link>
            <Link
              to="/akun"
              onClick={onNavigate}
              className="grid size-10 shrink-0 place-items-center rounded-[9px] text-white/55 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Ganti password"
              title="Ganti password"
            >
              <KeyRound className="size-4" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => {
                void logout().then(() => navigate('/login'));
              }}
              className="grid size-10 shrink-0 place-items-center rounded-[9px] text-white/55 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Keluar"
              title="Keluar"
            >
              <LogOut className="size-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function AppShell() {
  const [drawerMounted, setDrawerMounted] = useState(false);
  const [drawerState, setDrawerState] = useState<'open' | 'closing'>('closing');
  const closeTimer = useRef<number | null>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const { user } = useAuth();
  const section = sectionLabel(location.pathname);

  const openDrawer = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    setDrawerMounted(true);
    setDrawerState('closing');
    requestAnimationFrame(() => requestAnimationFrame(() => setDrawerState('open')));
  };

  const closeDrawer = () => {
    setDrawerState('closing');
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setDrawerMounted(false), 200);
  };

  useEffect(
    () => () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!drawerMounted) return;
    closeDrawer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerMounted || drawerState !== 'open') return;
    const previousOverflow = document.body.style.overflow;
    const previousActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => drawerCloseRef.current?.focus({ preventScroll: true }), 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeDrawer();
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = drawerRef.current;
      if (!panel) return;
      const nodes = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((node) => node.offsetParent !== null);
      if (nodes.length === 0) {
        event.preventDefault();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      previousActive?.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerMounted, drawerState]);

  return (
    <div className="min-h-dvh bg-canvas">
      <a
        href="#main-content"
        className="sr-only z-[60] rounded-lg bg-surface text-sm font-semibold text-fg shadow-lg focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:px-4 focus:py-2"
      >
        Lewati ke konten
      </a>

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] bg-ink lg:block">
        <SidebarContent />
      </aside>

      {drawerMounted ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className={clsx(
              'absolute inset-0 bg-ink/65 transition-opacity duration-200 ease-out',
              drawerState === 'open' ? 'opacity-100' : 'opacity-0',
            )}
            onClick={closeDrawer}
            aria-hidden="true"
          />
          <aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigasi utama"
            data-state={drawerState}
            className={clsx(
              'absolute inset-y-0 left-0 w-[min(88vw,300px)] bg-ink shadow-2xl transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
              drawerState === 'open' ? 'translate-x-0' : '-translate-x-full',
            )}
          >
            <button
              ref={drawerCloseRef}
              type="button"
              onClick={closeDrawer}
              className="absolute right-3 top-3 z-10 grid size-10 place-items-center rounded-[9px] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Tutup menu"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
            <SidebarContent onNavigate={closeDrawer} />
          </aside>
        </div>
      ) : null}

      <div className="min-w-0 lg:pl-[264px]">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-canvas/92 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={openDrawer}
            className="icon-button lg:hidden"
            aria-label="Buka menu"
            aria-haspopup="dialog"
          >
            <Menu className="size-5" aria-hidden="true" />
          </button>

          <div className="min-w-0 leading-tight">
            <p className="hidden text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted sm:block">
              Ruang kerja
            </p>
            <p className="break-words text-[13px] font-semibold text-fg sm:text-[14px]">{section}</p>
          </div>

          <div className="flex-1" />

          <Link to="/live" className={buttonClass('secondary', 'sm', 'hidden sm:inline-flex')}>
            <Radio className="size-3.5 text-aka-text" aria-hidden="true" />
            Live publik
          </Link>
          <span className="hidden items-center gap-1.5 rounded-full border border-jade-line bg-jade-soft px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-jade-ink md:inline-flex">
            <span className="size-1.5 rounded-full bg-jade" aria-hidden="true" />
            Sistem aktif
          </span>
          <ThemeToggle />
          <Link
            to="/akun"
            className="grid size-10 place-items-center rounded-[10px] transition-colors hover:bg-surface-2"
            aria-label="Buka akun"
            title="Akun"
          >
            <Avatar name={user?.name ?? 'Tatami Arena'} size="sm" />
          </Link>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-[1480px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div key={location.pathname} className="page-enter">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
