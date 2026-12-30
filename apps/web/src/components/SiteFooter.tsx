import clsx from 'clsx';
import { Trophy } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * Public-site footer: brand and HikariCoding copyright on the first row, page
 * context below. `dark` is for ink-surfaced pages (competition live board).
 */
export function SiteFooter({
  tone = 'light',
  meta,
}: {
  tone?: 'light' | 'dark';
  meta?: ReactNode;
}) {
  const dark = tone === 'dark';
  return (
    <footer
      className={clsx(
        'border-t',
        dark ? 'border-white/10 bg-ink text-white' : 'border-line bg-surface text-fg',
      )}
    >
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <span
            className={clsx(
              'inline-flex items-center gap-2 font-display text-[18px] font-semibold uppercase leading-none tracking-[0.08em]',
              dark ? 'text-white' : 'text-fg',
            )}
          >
            <Trophy
              className={clsx('size-4', dark ? 'text-gold-bright' : 'text-gold-text')}
              aria-hidden="true"
            />
            Tatami Arena
          </span>
          <p
            className={clsx(
              'text-[11px] font-semibold uppercase leading-snug tracking-[0.12em]',
              dark ? 'text-white/60' : 'text-muted',
            )}
          >
            © {new Date().getFullYear()} HikariCoding
          </p>
        </div>
        {meta ? (
          <p
            className={clsx(
              'mt-1.5 break-words text-[12px] leading-relaxed',
              dark ? 'text-white/60' : 'text-muted',
            )}
          >
            {meta}
          </p>
        ) : null}
      </div>
    </footer>
  );
}
