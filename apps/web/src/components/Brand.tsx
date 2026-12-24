import clsx from 'clsx';

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={clsx('size-10', className)} aria-hidden="true">
      <rect width="48" height="48" rx="10" fill="#0d1218" />
      <path d="M8 8h14v14H8z" fill="#c9382b" />
      <path d="M26 8h14v14H26z" fill="#f3eee4" />
      <path d="M8 26h14v14H8z" fill="#f3eee4" />
      <path d="M26 26h14v14H26z" fill="#2b52c0" />
      <circle cx="24" cy="24" r="5.5" fill="#0d1218" />
      <circle cx="24" cy="24" r="2" fill="#f3eee4" />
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
            'font-display text-[24px] font-bold uppercase leading-none tracking-[0.11em]',
            tone === 'light' ? 'text-white' : 'text-fg',
          )}
        >
          Tatami
        </p>
        <p
          className={clsx(
            'mt-1 text-[10.5px] font-semibold uppercase tracking-[0.3em]',
            tone === 'light' ? 'text-white/65' : 'text-muted',
          )}
        >
          Arena
        </p>
      </div>
    </div>
  );
}
