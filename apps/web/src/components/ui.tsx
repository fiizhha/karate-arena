import clsx from 'clsx';
import { Loader2, X, type LucideIcon } from 'lucide-react';
import {
  useEffect,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'aka' | 'ao' | 'gold';
type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-white hover:bg-ink-soft disabled:hover:bg-ink',
  secondary: 'border border-line bg-white text-ink hover:border-ink/25 hover:bg-paper-soft',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-ink',
  danger: 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100',
  aka: 'bg-aka text-white hover:bg-red-700',
  ao: 'bg-ao text-white hover:bg-blue-700',
  gold: 'bg-gold text-white hover:bg-amber-700',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 rounded-md px-2.5 text-[11.5px]',
  md: 'h-10 gap-2 rounded-lg px-3.5 text-[13px]',
  lg: 'h-11 gap-2 rounded-lg px-4 text-sm',
};

export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string,
): string {
  return clsx(
    'inline-flex select-none items-center justify-center whitespace-nowrap font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0',
    BUTTON_VARIANTS[variant],
    BUTTON_SIZES[size],
    className,
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: LucideIcon;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  className,
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      type={props.type ?? 'button'}
      className={buttonClass(variant, size, className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : Icon ? <Icon className="size-4" /> : null}
      {children}
    </button>
  );
}

export function Card({
  children,
  className,
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'article';
}) {
  return <Tag className={clsx('card-surface', className)}>{children}</Tag>;
}

type BadgeTone = 'neutral' | 'ink' | 'red' | 'blue' | 'green' | 'amber' | 'gold' | 'violet';

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-600 ring-slate-200',
  ink: 'bg-ink text-white ring-ink',
  red: 'bg-red-50 text-red-700 ring-red-200',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200',
  gold: 'bg-amber-100 text-amber-800 ring-amber-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
};

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] ring-1 ring-inset',
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  className,
  htmlFor,
}: {
  label?: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={className}>
      {label ? (
        <label htmlFor={htmlFor} className="field-label">
          {label}
        </label>
      ) : null}
      {children}
      {error ? <p className="mt-1 text-[11px] font-medium text-aka">{error}</p> : null}
      {hint && !error ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={clsx('field-input', className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx('field-input appearance-none', className)} {...props}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={clsx('field-input min-h-[96px] resize-y', className)} {...props} />;
}

export function Tabs({
  items,
  value,
  onChange,
  variant = 'underline',
  className,
}: {
  items: Array<{ value: string; label: string; count?: number }>;
  value: string;
  onChange: (value: string) => void;
  variant?: 'underline' | 'pills';
  className?: string;
}) {
  if (variant === 'pills') {
    return (
      <div className={clsx('flex flex-wrap items-center gap-1.5', className)}>
        {items.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => onChange(item.value)}
            className={clsx(
              'inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-[12px] font-semibold transition-colors duration-150',
              value === item.value
                ? 'bg-ink text-white'
                : 'bg-white text-slate-600 ring-1 ring-line hover:text-ink',
            )}
          >
            {item.label}
            {item.count != null ? (
              <span
                className={clsx(
                  'rounded px-1.5 py-0.5 text-[9.5px] font-bold tnum',
                  value === item.value ? 'bg-white/15 text-white/80' : 'bg-slate-100 text-slate-500',
                )}
              >
                {item.count}
              </span>
            ) : null}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className={clsx('flex flex-wrap items-center gap-x-1 border-b border-line', className)}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          onClick={() => onChange(item.value)}
          className={clsx(
            'relative -mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-[12px] font-semibold transition-colors duration-150 sm:px-3.5 sm:py-3',
            value === item.value
              ? 'border-aka text-ink'
              : 'border-transparent text-slate-500 hover:text-ink',
          )}
        >
          {item.label}
          {item.count != null ? (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-500 tnum">
              {item.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  const widths = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6">
      <div
        className="absolute inset-0 animate-fade bg-ink/60 backdrop-blur-[3px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={clsx(
          'relative z-10 flex max-h-[92dvh] w-full animate-pop flex-col overflow-hidden rounded-t-2xl border border-line bg-white shadow-2xl sm:rounded-2xl',
          widths[size],
        )}
      >
        <div className="h-1 shrink-0 bg-aka" aria-hidden="true" />
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line bg-white px-4 py-4 sm:gap-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 className="break-words font-display text-xl font-semibold uppercase leading-tight tracking-[0.01em] text-ink sm:text-2xl sm:leading-none">
              {title}
            </h2>
            {description ? (
              <p className="mt-1.5 break-words text-[12px] leading-relaxed text-slate-500">{description}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-md p-2 text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-ink"
            aria-label="Tutup"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">{children}</div>
        {footer ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-paper-soft px-4 py-4 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  back,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        {back ? <div className="mb-2 min-w-0 break-words">{back}</div> : null}
        {eyebrow ? (
          <p className="eyebrow mb-2 flex items-start gap-2 break-words">
            <span className="mt-[0.45em] inline-block h-px w-6 shrink-0 bg-aka" aria-hidden="true" />
            <span className="min-w-0">{eyebrow}</span>
          </p>
        ) : null}
        <h1 className="display-title break-words text-[30px] text-ink sm:text-[42px]">{title}</h1>
        {description ? (
          <p className="mt-2.5 max-w-3xl break-words text-[13px] leading-relaxed text-slate-600">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'ink',
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: LucideIcon;
  tone?: 'ink' | 'aka' | 'ao' | 'gold' | 'green';
}) {
  const tones = {
    ink: 'bg-ink text-white',
    aka: 'bg-red-50 text-aka',
    ao: 'bg-blue-50 text-ao',
    gold: 'bg-amber-50 text-gold',
    green: 'bg-emerald-50 text-emerald-600',
  };
  const rules = {
    ink: 'bg-ink',
    aka: 'bg-aka',
    ao: 'bg-ao',
    gold: 'bg-gold',
    green: 'bg-jade',
  };
  return (
    <Card className="relative overflow-hidden p-4 pl-4">
      <span className={clsx('absolute inset-y-0 left-0 w-0.5', rules[tone])} aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-[10px] font-bold uppercase tracking-[0.15em] text-slate-500">
            {label}
          </p>
          <p className="mt-2 break-words font-display text-[32px] font-semibold leading-none text-ink tnum">
            {value}
          </p>
          {hint ? <p className="mt-2 break-words text-[11px] leading-snug text-slate-500">{hint}</p> : null}
        </div>
        {Icon ? (
          <span className={clsx('grid size-8 shrink-0 place-items-center rounded-md', tones[tone])}>
            <Icon className="size-4" />
          </span>
        ) : null}
      </div>
    </Card>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        'corner-marks flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-white/55 px-6 py-12 text-center',
        className,
      )}
    >
      <span className="grid size-11 place-items-center rounded-lg border border-line bg-paper-soft text-slate-500">
        <Icon className="size-5" />
      </span>
      <h3 className="mt-4 break-words font-display text-2xl font-semibold uppercase tracking-[0.01em] text-ink">
        {title}
      </h3>
      {description ? (
        <p className="mt-1.5 max-w-sm break-words text-[12.5px] leading-relaxed text-slate-500">{description}</p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('size-5 animate-spin text-slate-400', className)} />;
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  const palette = ['bg-red-100 text-red-700', 'bg-blue-100 text-blue-700', 'bg-emerald-100 text-emerald-700', 'bg-amber-100 text-amber-700', 'bg-violet-100 text-violet-700'];
  let hash = 0;
  for (const char of name) hash = (hash + char.charCodeAt(0)) % palette.length;
  const sizes = { sm: 'size-7 text-[10px]', md: 'size-9 text-xs', lg: 'size-12 text-sm' };
  return (
    <span
      className={clsx(
        'grid shrink-0 place-items-center rounded-md font-bold tnum',
        palette[hash],
        sizes[size],
      )}
    >
      {initials || '?'}
    </span>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={clsx('h-1 overflow-hidden rounded-full bg-slate-100', className)}>
      <div
        className="h-full rounded-full bg-jade transition-[width] duration-500 ease-out"
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={clsx('h-px bg-line', className)} />;
}
