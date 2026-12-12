import { useEffect, useState } from 'react';
import { ArrowRight, KeyRound, LayoutGrid, MonitorPlay, ShieldCheck, Wifi } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Brand } from '../components/Brand';
import { Button, Field, Input } from '../components/ui';

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = 'Masuk — Tatami Arena';
  }, []);

  if (!loading && user) return <Navigate to={from} replace />;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[1.08fr_0.92fr]">
      <section className="relative hidden overflow-hidden bg-ink px-10 py-10 text-white lg:flex lg:flex-col xl:px-14">
        <div className="absolute inset-0 texture-grid opacity-60" />
        <div className="absolute -right-24 top-1/3 size-[420px] rounded-full bg-aka/20 blur-[110px]" />
        <div className="absolute -bottom-32 left-0 size-[360px] rounded-full bg-ao/25 blur-[100px]" />

        <div className="relative z-10">
          <Brand />
        </div>

        <div className="relative z-10 my-auto max-w-[560px] py-12">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/70">
            <span className="size-1.5 rounded-full bg-aka" />
            Manajemen turnamen karate
          </p>
          <h1 className="display-title text-[64px] leading-[0.88] xl:text-[80px]">
            Satu tatami.
            <br />
            <span className="text-white/40">Satu sistem.</span>
          </h1>
          <p className="mt-6 max-w-md text-[15px] leading-relaxed text-white/60">
            Dari undian bagan, papan skor ring, sampai hasil live untuk penonton — semua bergerak
            dalam satu alur yang rapi.
          </p>

          <div className="mt-9 grid gap-3 sm:grid-cols-2">
            {[
              { icon: LayoutGrid, title: 'Undian otomatis', text: 'Bye ke unggulan, kontingen dipisah.' },
              { icon: MonitorPlay, title: 'Papan skor desktop', text: 'Operator ring + layar tatami.' },
              { icon: Wifi, title: 'Sinkronisasi hasil', text: 'Hasil masuk ke bagan & live page.' },
              { icon: ShieldCheck, title: 'Data terkunci', text: 'Bagan terbit tidak berubah diam-diam.' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-sm"
                >
                  <Icon className="size-5 text-aka" />
                  <p className="mt-2.5 text-[12px] font-semibold text-white">{item.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-white/45">{item.text}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 flex items-end justify-between gap-6">
          <p className="text-[10px] uppercase tracking-[0.22em] text-white/30">
            Tatami Arena · 2026
          </p>
          <svg viewBox="0 0 260 90" className="h-20 w-64 text-white/20" aria-hidden="true">
            <path d="M10 20h40v50H10zM50 20h40v50H50zM90 20h40v50H90z" fill="none" stroke="currentColor" />
            <path d="M130 20h40v50h-40zM170 20h40v50h-40z" fill="none" stroke="currentColor" />
            <path d="M50 45h40M90 45h40M130 45h40M170 45h40" stroke="currentColor" />
            <circle cx="240" cy="45" r="12" fill="none" stroke="#dc2626" strokeWidth="2" />
            <circle cx="240" cy="45" r="4" fill="#dc2626" />
          </svg>
        </div>
      </section>

      <section className="flex min-h-dvh items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-[420px]">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <Brand tone="dark" />
            <Link to="/live" className="text-[11px] font-semibold text-slate-500 hover:text-ink">
              Live publik
            </Link>
          </div>

          <div className="mb-7">
            <p className="eyebrow">Ruang kerja panitia</p>
            <h2 className="display-title mt-2 text-4xl text-ink">Masuk ke arena</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Kelola undian, peserta, jadwal, dan hasil turnamen dari satu tempat.
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4 rounded-3xl border border-line bg-white p-6 shadow-[0_24px_60px_-36px_rgba(15,23,42,0.45)]">
            <Field label="Email" htmlFor="email">
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="nama@klub.id"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </Field>
            <Field label="Password" htmlFor="password">
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </Field>

            {error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[12px] font-medium leading-relaxed text-red-700">
                {error}
              </div>
            ) : null}

            <Button type="submit" size="lg" className="w-full" loading={submitting}>
              Masuk ke dashboard
              <ArrowRight className="size-4" />
            </Button>

            {import.meta.env.DEV ? (
              <button
                type="button"
                onClick={() => {
                  setEmail('admin@tatami.local');
                  setPassword('admin123');
                  setError(null);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-[#fbfaf6] px-3 py-2.5 text-[11px] font-semibold text-slate-500 transition hover:border-slate-300 hover:text-ink"
              >
                <KeyRound className="size-3.5" />
                Gunakan akun demo
              </button>
            ) : null}
          </form>

          <div className="mt-6 flex items-center justify-between gap-4 text-[11px] text-slate-500">
            <Link to="/live" className="font-semibold text-ink hover:text-aka">
              Lihat halaman live →
            </Link>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-emerald-600" />
              Sesi aman
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
