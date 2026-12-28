import type { ReactNode } from 'react';
import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

/**
 * Fixed mobile bottom bar. The parent decides the breakpoint (e.g. `lg:hidden`
 * for the admin shell, `md:hidden` for live pages) and keeps page content clear
 * of the bar with matching bottom padding. The wrapper includes the iOS home
 * indicator safe-area inset.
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
      className={clsx(
        'fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 shadow-[0_-10px_28px_-22px_rgba(0,0,0,0.55)] backdrop-blur supports-[backdrop-filter]:bg-surface/85',
        className,
      )}
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="mx-auto flex h-[60px] max-w-2xl items-stretch px-1.5">{children}</div>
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
  ariaExpanded,
  ariaHaspopup,
  ariaCurrent,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  /** Renders a router link when set, otherwise a button. */
  to?: string;
  onClick?: () => void;
  ariaLabel?: string;
  ariaExpanded?: boolean;
  ariaHaspopup?: 'dialog';
  ariaCurrent?: 'page' | 'step' | 'location';
}) {
  const className = clsx(
    'relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[4px] px-1 text-[10.5px] font-semibold leading-none transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ao',
    active ? 'text-aka-text' : 'text-muted hover:text-fg',
  );
  const content = (
    <>
      <span
        aria-hidden="true"
        className={clsx(
          'absolute inset-x-4 top-0 h-[2px] rounded-full bg-aka transition-opacity duration-150',
          active ? 'opacity-100' : 'opacity-0',
        )}
      />
      <Icon className="size-[19px] shrink-0" aria-hidden="true" />
      <span className="max-w-full truncate">{label}</span>
    </>
  );

  if (to) {
    return (
      <Link
        to={to}
        onClick={onClick}
        aria-label={ariaLabel}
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
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHaspopup}
      aria-current={ariaCurrent}
      className={className}
    >
      {content}
    </button>
  );
}
