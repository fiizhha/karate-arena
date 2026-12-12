import clsx from 'clsx';

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={clsx('size-10', className)} aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#0f172a" />
      <path d="M9 9h12v12H9z" fill="#dc2626" />
      <path d="M27 9h12v12H27z" fill="#f6f3ec" opacity="0.92" />
      <path d="M9 27h12v12H9z" fill="#f6f3ec" opacity="0.92" />
      <path d="M27 27h12v12H27z" fill="#2563eb" />
      <circle cx="24" cy="24" r="5.5" fill="#0f172a" />
      <circle cx="24" cy="24" r="2" fill="#f6f3ec" />
    </svg>
  );
}

export function Brand({
  className,
  compact = false,
  tone = 'light',
}: {
  className?: string;
  compact?: boolean;
  tone?: 'light' | 'dark';
}) {
  return (
    <div className={clsx('flex items-center gap-3', className)}>
      <BrandMark className={compact ? 'size-9' : 'size-11'} />
      <div className="leading-none">
        <p
          className={clsx(
            'font-display text-[22px] font-bold uppercase tracking-[0.08em]',
            tone === 'light' ? 'text-white' : 'text-ink',
          )}
        >
          Tatami
        </p>
        <p
          className={clsx(
            'mt-0.5 text-[10px] font-semibold uppercase tracking-[0.42em]',
            tone === 'light' ? 'text-white/50' : 'text-slate-500',
          )}
        >
          Arena
        </p>
      </div>
    </div>
  );
}
