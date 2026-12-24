import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { Avatar, Spinner } from './components/ui';
import { useAuth } from './lib/auth';
import { AccountPage } from './pages/AccountPage';
import { AthletesDirectoryPage } from './pages/AthletesDirectoryPage';
import { CompetitionPage } from './pages/CompetitionPage';
import { CompetitionsPage } from './pages/CompetitionsPage';
import { DashboardPage } from './pages/DashboardPage';
import { EventPage } from './pages/EventPage';
import { ImportPage } from './pages/ImportPage';
import { LoginPage } from './pages/LoginPage';
import { LiveCompetitionPage } from './pages/live/LiveCompetitionPage';
import { LiveIndexPage } from './pages/live/LiveIndexPage';
import { NotFoundPage } from './pages/NotFoundPage';

function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center bg-canvas px-6">
        <div className="flex flex-col items-center gap-4 text-center" role="status" aria-live="polite">
          <span className="grid size-14 place-items-center rounded-[14px] border border-line bg-surface">
            <Avatar name="Tatami Arena" size="md" />
          </span>
          <div className="flex items-center gap-2.5 text-muted">
            <Spinner className="size-4" />
            <p className="text-[13px] font-semibold">Memuat arena</p>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return <Outlet />;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/live" element={<LiveIndexPage />} />
      <Route path="/live/:slug" element={<LiveCompetitionPage />} />

      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="/kompetisi" element={<CompetitionsPage />} />
          <Route path="/kompetisi/:competitionId" element={<CompetitionPage />} />
          <Route path="/kompetisi/:competitionId/import" element={<ImportPage />} />
          <Route path="/kompetisi/:competitionId/nomor/:eventId" element={<EventPage />} />
          <Route path="/peserta" element={<AthletesDirectoryPage />} />
          <Route path="/akun" element={<AccountPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
