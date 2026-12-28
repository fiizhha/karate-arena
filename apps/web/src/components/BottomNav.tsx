import type { ReactNode } from 'react';
import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

const EASE = 'ease-[cubic-bezier(0.22,1,0.36,1)]';

/**
 * Floating mobile navigation capsule, detached from the bottom and sides.
 * The active destination expands into a paper pill with its label; the rest
 * stay as quiet icon-only targets. The parent decides the breakpoint (e.g.
 * `lg:hidden` for the admin shell, `md:hidden` for live pages) and keeps page
 * content clear of the bar with matching bottom padding.
 */
export function BottomNav({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={clsx('pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4', className)}
      style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 14px)' }}
    >
      <div className="pointer-events-auto flex h-16 w-full max-w-[420px] items-center gap-1 rounded-full border border-white/10 bg-ink p-1.5 text-white shadow-[0_24px_48px_-18px_rgba(7,11,16,0.65),0_8px_20px_-10px_rgba(7,11,16,0.5)]">
        {children}
      </div>
    </nav>
  );
}

export function BottomNavItem({
  icon: Icon,
  label,
  active = false,
  to,
  onClick,
  ariaLabel,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  /** Renders a router link when set, otherwise a button. */
  to?: string;
  onClick?: () => void;
  ariaLabel?: string;
}) {
  const title = ariaLabel ?? label;
  const className = clsx(
    'group relative flex h-full min-w-0 shrink basis-0 items-center justify-center rounded-full px-2 outline-none motion-reduce:transition-none',
    `transition-[flex-grow,background-color,color,box-shadow,transform] duration-300 ${EASE}`,
    'focus-visible:ring-2 focus-visible:ring-aka-bright focus-visible:ring-offset-2 focus-visible:ring-offset-ink active:scale-[0.96]',
    active
      ? 'grow-[2.4] bg-paper text-ink shadow-[0_8px_20px_-8px_rgba(0,0,0,0.55)]'
      : 'grow bg-transparent text-white/60 hover:bg-white/[0.06] hover:text-white',
  );
  const content = (
    <>
      <Icon
        className={clsx(
          'shrink-0 motion-reduce:transition-none',
          active ? 'size-[21px]' : 'size-5',
        )}
        strokeWidth={active ? 2.1 : 1.8}
        aria-hidden="true"
      />
      <span
        aria-hidden={!active}
        className={clsx(
          'overflow-hidden whitespace-nowrap text-[12.5px] font-semibold leading-none tracking-[-0.01em] motion-reduce:transition-none',
          `transition-[max-width,opacity,margin-left] duration-300 ${EASE}`,
          active ? 'ml-2 max-w-[7.5rem] opacity-100' : 'ml-0 max-w-0 opacity-0',
        )}
      >
        {label}
      </span>
    </>
  );

  if (to) {
    return (
      <Link
        to={to}
        onClick={onClick}
        aria-label={title}
        title={title}
        aria-current={active ? 'page' : undefined}
        className={className}
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={title}
      title={title}
      aria-current={active ? 'page' : undefined}
      className={className}
    >
      {content}
    </button>
  );
}
