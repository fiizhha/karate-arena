import { useState } from 'react';
import {
  ArrowRight,
  KeyRound,
  MonitorPlay,
  Moon,
  RefreshCw,
  ServerCog,
  ShieldCheck,
  Sun,
  WifiOff,
} from 'lucide-react';
import { ApiError, getServer, pairDevice, setServer, type PairResponse } from '../lib/api';
import type { DesktopTheme } from '../lib/prefs';
import { Brand, Button, Spinner } from '../components/ui';

const FEATURES = [
  {
    icon: MonitorPlay,
    title: 'Dua layar, satu kendali',
    description: 'Operator mengatur skor; penonton melihat papan skor penuh di layar kedua.',
  },
  {
    icon: WifiOff,
    title: 'Tetap jalan saat offline',
    description: 'Data turnamen tersimpan di perangkat. Hasil dikirim otomatis saat koneksi pulih.',
  },
  {
    icon: RefreshCw,
    title: 'Sinkron dengan website',
    description: 'Bagan, jadwal, dan hasil langsung terhubung ke halaman live turnamen.',
  },
];

export function PairingScreen({
  onPaired,
  theme,
  onToggleTheme,
}: {
  onPaired: (response: PairResponse) => void;
  theme: DesktopTheme;
  onToggleTheme: () => void;
}) {
  const [server, setServerValue] = useState(getServer());
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (code.trim().length < 4) {
      setError('Masukkan kode pairing minimal 4 karakter.');
      return;
    }
    setSubmitting(true);
    try {
      setServer(server);
      const response = await pairDevice(code, name);
      onPaired(response);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Gagal menghubungkan perangkat. Periksa kode dan server.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative grid h-dvh grid-cols-1 overflow-y-auto bg-paper lg:grid-cols-[1.05fr_1fr] lg:overflow-hidden">
      <aside className="relative hidden overflow-hidden bg-ink px-12 py-10 text-white lg:flex lg:flex-col">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
            maskImage: 'radial-gradient(ellipse at 30% 20%, black 20%, transparent 75%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-32 top-1/3 size-[28rem] rounded-full bg-red-600/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 bottom-0 size-[26rem] rounded-full bg-blue-600/20 blur-3xl"
        />

        <div className="relative">
          <Brand dark />
        </div>

        <div className="relative mt-14 max-w-xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.32em] text-amber-300/80">
            Papan skor turnamen
          </p>
          <h1 className="mt-4 font-display text-[clamp(3rem,4.6vw,4.8rem)] font-bold uppercase leading-[0.9]">
            Satu tatami.
            <br />
            Satu kendali.
            <br />
            <span className="text-white/40">Tanpa ragu.</span>
          </h1>
          <p className="mt-6 max-w-md text-sm leading-relaxed text-white/55">
            Aplikasi operator untuk mencatat skor kumite dan penilaian kata, sekaligus
            mengendalikan papan skor layar besar untuk penonton.
          </p>
        </div>

        <div className="relative mt-10 grid max-w-xl gap-3">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.035] px-4 py-3"
            >
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-white/[0.06] ring-1 ring-white/10">
                <feature.icon className="size-4 text-amber-300" />
              </span>
              <div>
                <p className="text-[13px] font-semibold text-white/85">{feature.title}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-white/40">
                  {feature.description}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="relative mt-auto pt-8">
          <div className="flex max-w-xl items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex size-2 items-center justify-center">
                <span className="size-2 animate-pulse rounded-full bg-emerald-400" />
              </span>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/45">
                Siap terhubung ke server turnamen
              </p>
            </div>
            <p className="font-display text-sm font-semibold uppercase tracking-[0.12em] text-white/60">
              v0.2.0
            </p>
          </div>
        </div>
      </aside>

      <button
        type="button"
        onClick={onToggleTheme}
        className="absolute right-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper/80 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-600 shadow-sm backdrop-blur transition hover:border-slate-300 hover:text-ink"
        title={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
        aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
      >
        {theme === 'dark' ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
        {theme === 'dark' ? 'Terang' : 'Gelap'}
      </button>

      <main className="flex items-center justify-center px-6 py-10 sm:px-10">
        <div className="w-full max-w-[420px] animate-rise">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <Brand compact />
          </div>

          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-slate-400">
            Perangkat operator
          </p>
          <h2 className="mt-2 font-display text-[2.4rem] font-bold uppercase leading-none">
            Hubungkan tatami
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-500">
            Masukkan kode pairing yang tampil di halaman <strong>Perangkat</strong> pada web
            admin turnamen. Satu perangkat terhubung ke satu nomor tatami.
          </p>

          <form onSubmit={submit} className="mt-8 space-y-4">
            <div>
              <label htmlFor="pairing-code" className="op-label">
                Kode pairing
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="pairing-code"
                  value={code}
                  onChange={(event) =>
                    setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))
                  }
                  placeholder="A1B2C3"
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  className="op-input h-14 pl-11 text-center font-display text-2xl font-bold uppercase tracking-[0.38em] placeholder:text-slate-300"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                Kode berlaku untuk satu perangkat. Minta admin membuat ulang bila kedaluwarsa.
              </p>
            </div>

            <div>
              <label htmlFor="device-name" className="op-label">
                Nama perangkat <span className="font-normal normal-case tracking-normal text-slate-400">(opsional)</span>
              </label>
              <input
                id="device-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Contoh: Laptop Tatami 1"
                className="op-input"
              />
            </div>

            <details className="group rounded-xl border border-line bg-white/60 px-4 py-3">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-[12px] font-semibold text-slate-600">
                <ServerCog className="size-3.5" />
                Pengaturan server
                <span className="ml-auto text-[11px] font-normal text-slate-400 group-open:hidden">
                  {server}
                </span>
              </summary>
              <div className="mt-3">
                <label htmlFor="server-url" className="op-label">
                  Alamat API
                </label>
                <input
                  id="server-url"
                  value={server}
                  onChange={(event) => setServerValue(event.target.value)}
                  placeholder="http://127.0.0.1:4000"
                  className="op-input font-mono text-[12px]"
                />
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Gunakan alamat VPS turnamen saat hari pertandingan, misalnya
                  https://arena.domain.id.
                </p>
              </div>
            </details>

            {error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] leading-relaxed text-red-700">
                {error}
              </div>
            ) : null}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={submitting}
              className="w-full justify-between px-5"
            >
              <span>{submitting ? 'Menghubungkan…' : 'Hubungkan perangkat'}</span>
              {submitting ? <Spinner className="size-4" /> : <ArrowRight className="size-4" />}
            </Button>
          </form>

          <div className="mt-8 flex items-start gap-2 rounded-xl bg-white/60 px-3 py-2.5 text-[11px] leading-relaxed text-slate-500 ring-1 ring-line/70">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
            Token perangkat disimpan lokal dan hanya dipakai untuk mengirim hasil tatami ini.
          </div>
        </div>
      </main>
    </div>
  );
}
