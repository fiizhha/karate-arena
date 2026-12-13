import clsx from 'clsx';

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={clsx('size-10', className)} aria-hidden="true">
      <rect width="48" height="48" rx="11" fill="#0d1218" />
      <path d="M9 9h12v12H9z" fill="#d93a2b" />
      <path d="M27 9h12v12H27z" fill="#f2ede2" opacity="0.94" />
      <path d="M9 27h12v12H9z" fill="#f2ede2" opacity="0.94" />
      <path d="M27 27h12v12H27z" fill="#2d55c8" />
      <circle cx="24" cy="24" r="5.5" fill="#0d1218" />
      <circle cx="24" cy="24" r="2" fill="#f2ede2" />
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
            'font-display text-[23px] font-bold uppercase leading-none tracking-[0.1em]',
            tone === 'light' ? 'text-white' : 'text-ink',
          )}
        >
          Tatami
        </p>
        <p
          className={clsx(
            'mt-1 text-[11px] font-semibold uppercase tracking-[0.32em]',
            tone === 'light' ? 'text-white/70' : 'text-slate-500',
          )}
        >
          Arena
        </p>
      </div>
    </div>
  );
}
