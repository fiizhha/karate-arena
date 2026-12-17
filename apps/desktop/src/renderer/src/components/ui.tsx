import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, Info, Loader2, Lock, X } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { MatchStatus } from '@karate/core';

type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger' | 'gold' | 'aka' | 'ao';
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'btn-primary shadow-sm',
  outline: 'border border-line bg-white text-ink hover:border-slate-300 hover:bg-paper-soft',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-ink',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
  gold: 'bg-amber-500 text-amber-950 hover:bg-amber-400 shadow-sm',
  aka: 'bg-aka text-white hover:bg-red-700 shadow-sm',
  ao: 'bg-ao text-white hover:bg-blue-700 shadow-sm',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 rounded-lg px-2.5 text-[12px]',
  md: 'h-10 gap-2 rounded-xl px-4 text-sm',
  lg: 'h-12 gap-2 rounded-xl px-5 text-[15px]',
  icon: 'size-9 rounded-xl',
};

export function Button({
  variant = 'outline',
  size = 'md',
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <button
      type="button"
      {...props}
      className={clsx(
        'inline-flex shrink-0 items-center justify-center font-semibold transition disabled:cursor-not-allowed disabled:opacity-45',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('size-5 animate-spin', className)} aria-hidden="true" />;
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={clsx('size-9', className)} aria-hidden="true">
      <rect width="48" height="48" rx="13" fill="#0f172a" />
      <path d="M9 9h12v12H9z" fill="#dc2626" />
      <path d="M27 9h12v12H27z" fill="#f6f3ec" opacity="0.92" />
      <path d="M9 27h12v12H9z" fill="#f6f3ec" opacity="0.92" />
      <path d="M27 27h12v12H27z" fill="#2563eb" />
      <circle cx="24" cy="24" r="5.5" fill="#0f172a" />
      <circle cx="24" cy="24" r="2" fill="#f6f3ec" />
    </svg>
  );
}

export function Brand({ dark = false, compact = false }: { dark?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark className={compact ? 'size-8' : 'size-9'} />
      <div className="leading-none">
        <p
          className={clsx(
            'font-display text-[19px] font-bold uppercase tracking-[0.06em]',
            dark ? 'text-white' : 'text-ink',
          )}
        >
          Tatami
        </p>
        <p
          className={clsx(
            'mt-0.5 text-[8.5px] font-semibold uppercase tracking-[0.34em]',
            dark ? 'text-white/45' : 'text-slate-500',
          )}
        >
          Arena
        </p>
      </div>
    </div>
  );
}

const STATUS_STYLES: Record<MatchStatus, { label: string; className: string; dot?: boolean }> = {
  live: {
    label: 'Berjalan',
    className: 'bg-red-50 text-red-700 ring-red-200',
    dot: true,
  },
  ready: { label: 'Siap', className: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  pending: { label: 'Menunggu', className: 'bg-paper-deep text-slate-600 ring-line' },
  completed: { label: 'Selesai', className: 'bg-white text-slate-500 ring-line' },
  walkover: { label: 'WO', className: 'bg-amber-50 text-amber-700 ring-amber-200' },
  empty: { label: 'Kosong', className: 'bg-paper-soft text-slate-400 ring-line' },
};

export function StatusPill({ status, className }: { status: MatchStatus; className?: string }) {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES.pending;
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] ring-1',
        style.className,
        className,
      )}
    >
      {style.dot ? (
        <span className="relative flex size-1.5">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500/70" />
          <span className="relative inline-flex size-1.5 rounded-full bg-red-500" />
        </span>
      ) : null}
      {style.label}
    </span>
  );
}

export function DisciplinePill({
  discipline,
  className,
}: {
  discipline: 'kata' | 'kumite';
  className?: string;
}) {
  return (
    <span
      className={clsx(
        'inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] ring-1',
        discipline === 'kata'
          ? 'bg-amber-50 text-amber-700 ring-amber-200'
          : 'bg-blue-50 text-blue-700 ring-blue-200',
        className,
      )}
    >
      {discipline}
    </span>
  );
}

export type ToastTone = 'success' | 'error' | 'info';

export function Toast({
  message,
  tone,
  onClose,
}: {
  message: string;
  tone: ToastTone;
  onClose: () => void;
}) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'error' ? AlertTriangle : Info;
  return (
    <div
      role="status"
      className={clsx(
        'animate-rise fixed bottom-5 left-1/2 z-50 flex max-w-md -translate-x-1/2 items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-xl',
        tone === 'success' && 'border-emerald-200 bg-emerald-50 text-emerald-900',
        tone === 'error' && 'border-red-200 bg-red-50 text-red-900',
        tone === 'info' && 'border-slate-200 bg-white text-ink',
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span className="flex-1 leading-snug">{message}</span>
      <button
        type="button"
        onClick={onClose}
        className="rounded p-0.5 opacity-50 transition hover:opacity-100"
        aria-label="Tutup notifikasi"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={clsx(
        'text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500',
        className,
      )}
    >
      {children}
    </p>
  );
}

export function ReadOnlyBadge({ className }: { className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-slate-600 ring-1 ring-line',
        className,
      )}
    >
      <Lock className="size-2.5" aria-hidden="true" />
      Hanya baca
    </span>
  );
}
