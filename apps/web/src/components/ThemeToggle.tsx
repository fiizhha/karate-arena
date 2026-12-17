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
  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
      aria-pressed={theme === 'dark'}
      className={clsx(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-md border transition-colors duration-150',
        tone === 'onDark'
          ? 'border-white/15 bg-white/[0.06] text-white/75 hover:bg-white/10 hover:text-white'
          : 'border-line bg-white text-slate-600 hover:border-ink/25 hover:bg-paper-soft hover:text-ink',
        className,
      )}
    >
      {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}
