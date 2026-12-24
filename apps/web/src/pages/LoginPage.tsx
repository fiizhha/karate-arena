import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Brand } from '../components/Brand';
import { Button, Field, InlineAlert, Input } from '../components/ui';

const FLOW = [
  { step: '01', title: 'Undian', text: 'Peserta, bye, dan kontingen tersusun otomatis.' },
  { step: '02', title: 'Ring', text: 'Operator menjalankan skor dari desktop tatami.' },
  { step: '03', title: 'Hasil', text: 'Bagan, medali, dan halaman live diperbarui.' },
];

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
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <section className="relative hidden overflow-hidden bg-ink px-10 py-10 text-white lg:flex lg:flex-col xl:px-16">
        <div className="relative z-10">
          <Brand />
        </div>

        <div className="relative z-10 my-auto max-w-[620px] py-12">
          <h1 className="display-title text-[72px] leading-[0.88] xl:text-[92px]">
            Satu tatami.
            <br />
            <span className="text-white/35">Satu sistem.</span>
          </h1>
          <p className="mt-7 max-w-md text-[15px] leading-relaxed text-white/70">
            Dari undian bagan, papan skor ring, sampai hasil live untuk penonton — semuanya bergerak
            dalam satu alur yang rapi.
          </p>

          <ol className="mt-10 grid gap-px overflow-hidden rounded-[14px] border border-white/12 bg-white/12 sm:grid-cols-3">
            {FLOW.map((item) => (
              <li key={item.step} className="bg-ink p-4 xl:p-5">
                <span className="font-display text-[13px] font-semibold tracking-[0.14em] text-aka-bright tnum">
                  {item.step}
                </span>
                <p className="mt-2 font-display text-[24px] font-semibold uppercase leading-none tracking-[0.03em] text-white">
                  {item.title}
                </p>
                <p className="mt-2 text-[12px] leading-relaxed text-white/60">{item.text}</p>
              </li>
            ))}
          </ol>

          <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-[12px] text-white/60">
            <li className="inline-flex items-center gap-2">
              <CheckCircle2 className="size-4 text-jade-bright" aria-hidden="true" />
              Undian otomatis
            </li>
            <li className="inline-flex items-center gap-2">
              <CheckCircle2 className="size-4 text-jade-bright" aria-hidden="true" />
              Papan skor desktop
            </li>
            <li className="inline-flex items-center gap-2">
              <CheckCircle2 className="size-4 text-jade-bright" aria-hidden="true" />
              Bagan terkunci setelah terbit
            </li>
          </ul>
        </div>

        <div className="relative z-10 flex flex-wrap items-end justify-between gap-4 border-t border-white/10 pt-5">
          <p className="text-[11px] uppercase tracking-[0.18em] text-white/45">Tatami Arena © 2026</p>
          <Link to="/live" className="text-[12px] font-semibold text-white/70 transition-colors hover:text-white">
            Buka halaman live publik →
          </Link>
        </div>
      </section>

      <section className="flex min-h-dvh items-center justify-center px-5 py-10 sm:px-8 lg:py-12">
        <div className="w-full max-w-[430px]">
          <div className="mb-9 flex flex-wrap items-center justify-between gap-3 lg:hidden">
            <Brand tone="dark" />
            <Link
              to="/live"
              className="inline-flex min-h-10 items-center rounded-lg px-2 text-[12px] font-semibold text-muted transition-colors hover:text-fg"
            >
              Live publik
            </Link>
          </div>

          <div className="mb-7">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Ruang kerja panitia</p>
            <h2 className="display-title mt-2 text-[44px] leading-[0.95] text-fg sm:text-[52px]">
              Masuk ke arena
            </h2>
            <p className="measure mt-3 text-sm leading-relaxed text-muted">
              Kelola undian, peserta, jadwal, dan hasil turnamen dari satu tempat.
            </p>
          </div>

          <form
            onSubmit={onSubmit}
            className="space-y-4 rounded-[18px] border border-line bg-surface p-5 shadow-[0_2px_4px_rgba(16,22,29,0.03),0_28px_60px_-38px_rgba(16,22,29,0.4)] sm:p-6"
          >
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
                placeholder="Masukkan password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </Field>

            {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}

            <Button type="submit" size="lg" className="w-full" loading={submitting}>
              Masuk ke dashboard
              {!submitting ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
            </Button>

            {import.meta.env.DEV ? (
              <button
                type="button"
                onClick={() => {
                  setEmail('admin@tatami.local');
                  setPassword('admin123');
                  setError(null);
                }}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-dashed border-line-strong bg-surface-2 px-3 text-[12px] font-semibold text-muted-strong transition-colors duration-150 hover:border-muted hover:text-fg"
              >
                <KeyRound className="size-3.5" aria-hidden="true" />
                Gunakan akun demo
              </button>
            ) : null}
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[12px] text-muted">
            <Link to="/live" className="inline-flex min-h-10 items-center font-semibold text-fg transition-colors hover:text-aka-text">
              Lihat halaman live →
            </Link>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-jade-text" aria-hidden="true" />
              Sesi aman
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
