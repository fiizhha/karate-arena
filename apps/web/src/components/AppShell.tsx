import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
  KeyRound,
  LayoutDashboard,
  Trophy,
  UserRound,
  Users,
} from 'lucide-react';
import clsx from 'clsx';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { NO_COMPETITION_ACCESS_MESSAGE, accountRoleLabel } from '../lib/labels';
import type { CompetitionListResponse } from '../lib/types';
import { Brand } from './Brand';
import { BottomNav, BottomNavItem } from './BottomNav';
import { PullToRefresh } from './PullToRefresh';
import { ThemeToggle } from './ThemeToggle';
import { Avatar } from './ui';

const NAV = [
  { to: '/', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/kompetisi', label: 'Kompetisi', shortLabel: 'Kompetisi', icon: Trophy, end: false },
  { to: '/peserta', label: 'Database Atlet', shortLabel: 'Atlet', icon: Users, end: false },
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

function SidebarContent() {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ['competitions'],
    queryFn: () => api<CompetitionListResponse>('/competitions'),
    staleTime: 30_000,
  });
  const competitions = data?.competitions?.slice(0, 4) ?? [];
  const canCreateCompetition = data?.canCreateCompetition ?? false;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-16 shrink-0 items-center border-b border-white/10 px-5 py-4">
        <Link
          to="/"
          aria-label="Tatami Arena"
          className="rounded-[4px] focus-visible:outline-white"
        >
          <Brand compact />
        </Link>
      </div>

      <nav aria-label="Navigasi utama" className="shrink-0 px-3 pb-2 pt-5">
        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/60">
          Ruang kerja
        </p>
        <div className="space-y-0.5">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  clsx(
                    'group flex min-h-11 items-center gap-3 rounded-[4px] px-3 text-[13px] font-semibold transition-colors duration-150',
                    isActive
                      ? 'bg-white/[0.08] text-white'
                      : 'text-white/60 hover:bg-white/[0.05] hover:text-white',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={clsx(
                        'size-4 shrink-0 transition-colors',
                        isActive ? 'text-aka-bright' : 'text-white/65 group-hover:text-white/85',
                      )}
                      aria-hidden="true"
                    />
                    <span className="flex-1">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      <div className="mx-5 my-4 h-px shrink-0 bg-white/10" />

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2 scrollbar-thin">
        <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/60">
          Kompetisi terbaru
        </p>
        {competitions.length === 0 ? (
          <p className="px-3 py-1 text-[12px] leading-relaxed text-white/55">
            {canCreateCompetition
              ? 'Belum ada kompetisi. Buat kompetisi pertama Anda.'
              : NO_COMPETITION_ACCESS_MESSAGE}
          </p>
        ) : (
          <div>
            <div className="divide-y divide-white/[0.07]">
              {competitions.map((competition) => (
                <Link
                  key={competition.id}
                  to={`/kompetisi/${competition.id}`}
                  className="group block px-3 py-2.5 text-white/70 transition-colors duration-150 hover:bg-white/[0.04] hover:text-white"
                >
                  <span className="block break-words text-[12px] font-semibold leading-snug">
                    {competition.name}
                  </span>
                  <span className="mt-1 block text-[11px] tracking-[0.03em] text-white/60 tnum">
                    {competition.eventCount ?? 0} nomor · {competition.athleteCount ?? 0} atlet
                    {competition.myRole === 'admin' ? ' · Dibagikan' : ''}
                  </span>
                </Link>
              ))}
            </div>
            <Link
              to="/kompetisi"
              className="mt-1.5 inline-flex min-h-9 items-center gap-1.5 rounded-[4px] px-3 text-[12px] font-semibold text-white/55 transition-colors hover:text-white"
            >
              Semua kompetisi <ChevronRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-white/10 p-3">
        {user ? (
          <div className="flex items-center gap-1.5">
            <Link
              to="/akun"
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[4px] px-2 py-2 transition-colors hover:bg-white/[0.05]"
            >
              <Avatar name={user.name} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[12px] font-semibold leading-tight text-white">
                  {user.name}
                </span>
                <span className="mt-0.5 block text-[11px] uppercase tracking-[0.1em] text-white/60">
                  {accountRoleLabel(user)}
                </span>
              </span>
            </Link>
            <Link
              to="/akun"
              className="grid size-10 shrink-0 place-items-center rounded-[4px] text-white/55 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Ganti password"
              title="Ganti password"
            >
              <KeyRound className="size-4" aria-hidden="true" />
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function AppShell() {
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const section = sectionLabel(location.pathname);
  const refreshWorkspace = useCallback(async () => {
    await queryClient.refetchQueries({ type: 'active' });
  }, [queryClient]);
  const isNavActive = (to: string, end?: boolean) =>
    end
      ? location.pathname === to
      : location.pathname === to || location.pathname.startsWith(`${to}/`);

  return (
    <div className="min-h-dvh bg-canvas">
      <PullToRefresh onRefresh={refreshWorkspace} />
      <a
        href="#main-content"
        className="sr-only z-[60] bg-surface text-sm font-semibold text-fg focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:border focus:border-line-strong focus:px-4 focus:py-2"
      >
        Lewati ke konten
      </a>

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] bg-ink lg:block">
        <SidebarContent />
      </aside>

      <BottomNav label="Navigasi bawah" className="lg:hidden">
        {NAV.map((item) => {
          const Icon = item.icon;
          return (
            <BottomNavItem
              key={item.to}
              to={item.to}
              icon={Icon}
              label={item.shortLabel}
              active={isNavActive(item.to, item.end)}
            />
          );
        })}
        <BottomNavItem
          to="/akun"
          icon={UserRound}
          label="Akun"
          active={isNavActive('/akun')}
        />
      </BottomNav>

      <div className="min-w-0 lg:pl-[264px]">
        <header
          className="sticky top-0 z-30 flex min-h-[calc(4rem+env(safe-area-inset-top))] items-center gap-3 border-b border-line bg-canvas px-4 pb-0 sm:px-6 lg:px-8"
          style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
        >
          <div className="flex min-w-0 items-center gap-2 leading-none">
            <span className="hidden text-[12px] text-muted sm:inline">Ruang kerja</span>
            <span className="hidden text-[12px] text-faint sm:inline" aria-hidden="true">
              /
            </span>
            <span className="break-words text-[13px] font-semibold text-fg">{section}</span>
          </div>

          <div className="flex-1" />

          <span className="hidden items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted md:inline-flex">
            <span className="size-1.5 rounded-full bg-jade" aria-hidden="true" />
            Sistem aktif
          </span>
          <ThemeToggle />
          <Link
            to="/akun"
            className="grid size-10 place-items-center rounded-[4px] transition-colors hover:bg-surface-2"
            aria-label="Buka akun"
            title="Akun"
          >
            <Avatar name={user?.name ?? 'Tatami Arena'} size="sm" />
          </Link>
        </header>

        <main
          id="main-content"
          className="mx-auto w-full max-w-[1480px] px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 lg:px-8 lg:py-8"
        >
          <div key={location.pathname} className="page-enter">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
