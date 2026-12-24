import clsx from 'clsx';
import { Moon, Sun } from 'lucide-react';
import { toggleTheme, useTheme } from '../lib/theme';

/**
 * Theme switch used on the operator shell and the public live pages.
 * `onDark` is for headers/heroes that stay ink-coloured in both themes.
 */
export function ThemeToggle({
  tone = 'surface',
  className,
}: {
  tone?: 'surface' | 'onDark';
  className?: string;
}) {
  const theme = useTheme();
  const label = theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap';
  const Icon = theme === 'dark' ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
      aria-pressed={theme === 'dark'}
      className={clsx(
        'inline-grid size-10 shrink-0 place-items-center rounded-[10px] border transition-colors duration-150',
        tone === 'onDark'
          ? 'border-white/15 bg-white/[0.06] text-white/80 hover:border-white/30 hover:bg-white/10 hover:text-white'
          : 'border-line bg-surface text-muted hover:border-line-strong hover:bg-surface-2 hover:text-fg',
        className,
      )}
    >
      <Icon key={theme} className="size-[18px] animate-pop" aria-hidden="true" />
    </button>
  );
}
