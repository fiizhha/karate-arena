import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { AuthProvider } from './lib/auth';
import { initTheme } from './lib/theme';
import { ToastProvider } from './lib/toast';
import './styles.css';

initTheme();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

// The admin workspace and the public live pages are two separate installable
// PWAs on the same origin: admin uses the root manifest + `/sw.js`, while the
// public live pages live under `/live/` with their own manifest + service
// worker. Register only in production so Vite's dev server and HMR stay
// untouched.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const pathname = window.location.pathname;
    const isLive = pathname === '/live' || pathname.startsWith('/live/');
    const registration = isLive
      ? navigator.serviceWorker.register('/live/sw.js', { scope: '/live/' })
      : navigator.serviceWorker.register('/sw.js', { scope: '/' });
    registration.catch(() => {
      // Installability is a progressive enhancement; the app works without it.
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
