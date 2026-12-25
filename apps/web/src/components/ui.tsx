import clsx from 'clsx';
import { AlertCircle, CheckCircle2, Info, Loader2, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'aka' | 'ao' | 'gold';
type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-[12px]',
  md: 'h-10 px-4 text-[13px]',
  lg: 'h-11 px-5 text-[13.5px]',
};

export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string,
): string {
  return clsx('btn', `btn-${variant}`, BUTTON_SIZES[size], className);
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
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : Icon ? <Icon className="size-4" aria-hidden="true" /> : null}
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
  neutral: 'border-line bg-surface-2 text-muted-strong',
  ink: 'border-ink bg-ink text-white',
  red: 'border-aka-line bg-aka-soft text-aka-ink',
  blue: 'border-ao-line bg-ao-soft text-ao-ink',
  green: 'border-jade-line bg-jade-soft text-jade-ink',
  amber: 'border-gold-line bg-gold-soft text-gold-ink',
  gold: 'border-gold-line bg-gold-soft text-gold-ink',
  violet: 'border-kata-line bg-kata-soft text-kata-ink',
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
        'inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 text-[11px] font-semibold uppercase leading-[1.45] tracking-[0.07em]',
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
    <div className={clsx('min-w-0', className)}>
      {label ? (
        <label htmlFor={htmlFor} className="field-label">
          {label}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="mt-1.5 flex items-start gap-1.5 text-[12px] font-medium leading-relaxed text-aka-text" role="alert">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
      {hint && !error ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={clsx('field-input', className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx('field-input', className)} {...props}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={clsx('field-input', className)} {...props} />;
}

export interface TabItem {
  value: string;
  label: string;
  count?: number;
}

export function Tabs({
  items,
  value,
  onChange,
  variant = 'underline',
  className,
  ariaLabel = 'Bagian halaman',
}: {
  items: TabItem[];
  value: string;
  onChange: (value: string) => void;
  variant?: 'underline' | 'pills';
  className?: string;
  ariaLabel?: string;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const layoutKey = items.map((item) => `${item.value}:${item.label}:${item.count ?? ''}`).join('|');

  const moveFocus = (index: number) => {
    const next = items[(index + items.length) % items.length];
    if (!next) return;
    onChange(next.value);
    tabRefs.current[items.indexOf(next)]?.focus();
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveFocus(index + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveFocus(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveFocus(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveFocus(items.length - 1);
    }
  };

  useLayoutEffect(() => {
    if (variant !== 'pills') return;
    const bar = barRef.current;
    const pill = pillRef.current;
    if (!bar || !pill) return;

    const place = (animate: boolean) => {
      const active = bar.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]');
      if (!active) return;
      if (!animate) pill.style.transition = 'none';
      pill.style.transform = `translateX(${active.offsetLeft}px)`;
      pill.style.width = `${active.offsetWidth}px`;
      if (!animate) {
        void pill.offsetWidth;
        pill.style.transition = '';
      }
    };

    place(false);
    const observer = new ResizeObserver(() => place(false));
    observer.observe(bar);
    return () => observer.disconnect();
  }, [variant, value, layoutKey]);

  if (variant === 'pills') {
    return (
      <div className={clsx('tab-scroll max-w-full pb-0.5', className)}>
        <div
          ref={barRef}
          role="tablist"
          aria-label={ariaLabel}
          className="tab-pill-track"
        >
          <span ref={pillRef} className="tab-pill" aria-hidden="true" />
          {items.map((item, index) => {
            const selected = value === item.value;
            return (
              <button
                key={item.value}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => onChange(item.value)}
                onKeyDown={(event) => onKeyDown(event, index)}
                className="tab-pill-tab"
              >
                {item.label}
                {item.count != null ? (
                  <span className="tab-count">{item.count}</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={clsx('tab-scroll -mx-1 px-1', className)}>
      <div role="tablist" aria-label={ariaLabel} className="tab-list-underline">
        {items.map((item, index) => {
          const selected = value === item.value;
          return (
            <button
              key={item.value}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={(event) => {
                onChange(item.value);
                event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }}
              onKeyDown={(event) => onKeyDown(event, index)}
              className="tab-underline"
            >
              {item.label}
              {item.count != null ? <span className="tab-count">{item.count}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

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
  const [mounted, setMounted] = useState(open);
  const [state, setState] = useState<'open' | 'closing'>(open ? 'open' : 'closing');
  const panelRef = useRef<HTMLDivElement>(null);
  const previousActiveRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();
  const descriptionId = useId();

  // Mount → paint closed → open, and play the short close state before unmount.
  useEffect(() => {
    if (open) {
      // Capture the trigger before the dialog content mounts (autofocus inside the
      // dialog must not overwrite the element focus should return to).
      if (!wasOpenRef.current) {
        wasOpenRef.current = true;
        const active = document.activeElement;
        if (!mounted && active instanceof HTMLElement) previousActiveRef.current = active;
      }
      setMounted(true);
      setState('closing');
      let second = 0;
      const first = requestAnimationFrame(() => {
        second = requestAnimationFrame(() => setState('open'));
      });
      return () => {
        cancelAnimationFrame(first);
        cancelAnimationFrame(second);
      };
    }
    if (!mounted) return;
    wasOpenRef.current = false;
    setState('closing');
    const timer = window.setTimeout(() => setMounted(false), 170);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || !mounted) return;
    const panel = panelRef.current;
    if (!previousActiveRef.current) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && !panel?.contains(active)) {
        previousActiveRef.current = active;
      }
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTarget = panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel;
    const focusTimer = window.setTimeout(
      () => focusTarget?.focus({ preventScroll: true }),
      0,
    );

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (node) => node.offsetParent !== null,
      );
      if (nodes.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const returnTarget = previousActiveRef.current;
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      previousActiveRef.current = null;
      if (returnTarget?.isConnected) returnTarget.focus({ preventScroll: true });
    };
  }, [open, mounted]);

  if (!mounted) return null;

  const widths = {
    sm: 'sm:max-w-md',
    md: 'sm:max-w-xl',
    lg: 'sm:max-w-3xl',
    xl: 'sm:max-w-5xl',
  };

  return createPortal(
    <div
      className="modal-layer"
      style={state === 'closing' ? { pointerEvents: 'none' } : undefined}
    >
      <div
        className="modal-backdrop"
        data-state={state}
        onClick={() => onCloseRef.current()}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        data-state={state}
        className={clsx('modal-panel outline-none', widths[size])}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6 sm:py-5">
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="break-words font-display text-[23px] font-semibold uppercase leading-[1.05] tracking-[0.02em] text-fg sm:text-[26px]"
            >
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1.5 break-words text-[12.5px] leading-relaxed text-muted">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            className="icon-button -mr-1 border-transparent bg-transparent"
            aria-label="Tutup"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 sm:py-5">{children}</div>
        {footer ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-line bg-surface-2 px-5 py-3.5 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
      <div className="min-w-0 max-w-3xl">
        {back ? <div className="mb-2.5 min-w-0 break-words">{back}</div> : null}
        <h1 className="display-title break-words text-[30px] text-fg sm:text-[34px] lg:text-[38px]">{title}</h1>
        {description ? (
          <p className="measure mt-2 break-words text-[13px] leading-relaxed text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function SectionHead({
  title,
  meta,
  action,
  className,
}: {
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx('section-head', className)}>
      <div className="min-w-0">
        <h2 className="section-title break-words">{title}</h2>
        {meta ? <p className="section-meta mt-1.5 break-words">{meta}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
    </div>
  );
}

/** Continuous ruled strip for headline numbers — never separate cards. */
export function MetricStrip({
  children,
  cols = 4,
  className,
}: {
  children: ReactNode;
  cols?: 2 | 3 | 4;
  className?: string;
}) {
  return (
    <dl
      className={clsx('metric-strip', className)}
      style={{ '--metric-cols': cols } as CSSProperties}
    >
      {children}
    </dl>
  );
}

export function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className="metric-cell">
      <dt className="overline-label">{label}</dt>
      <dd className="metric-value">{value}</dd>
      {hint ? <p className="mt-1.5 break-words text-[12px] leading-snug text-muted">{hint}</p> : null}
    </div>
  );
}

export function InlineAlert({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    info: { box: 'border-ao-line bg-ao-soft text-ao-ink', Icon: Info },
    success: { box: 'border-jade-line bg-jade-soft text-jade-ink', Icon: CheckCircle2 },
    warning: { box: 'border-gold-line bg-gold-soft text-gold-ink', Icon: TriangleAlert },
    danger: { box: 'border-aka-line bg-aka-soft text-aka-ink', Icon: AlertCircle },
  } as const;
  const selected = tones[tone];
  const Icon = selected.Icon;
  return (
    <div
      role={tone === 'danger' ? 'alert' : undefined}
      className={clsx('flex items-start gap-2.5 rounded-[5px] border px-3 py-2.5 text-[12.5px] leading-relaxed', selected.box, className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 break-words">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children}
      </div>
    </div>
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
    <div className={clsx('empty-panel', className)}>
      {Icon ? <Icon className="size-5 text-faint" aria-hidden="true" /> : null}
      <h3 className="mt-3 break-words font-display text-[22px] font-semibold uppercase leading-none tracking-[0.02em] text-fg">
        {title}
      </h3>
      {description ? (
        <p className="measure mt-2 break-words text-[13px] leading-relaxed text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('size-5 animate-spin text-muted', className)} aria-hidden="true" />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('skeleton h-4 w-full', className)} aria-hidden="true" />;
}

/**
 * Dotted wireframe stage shown only while real content is loading or being
 * processed. It previews the shape of the panel that is about to replace it.
 */
export function LoadingPanel({
  label = 'Memuat data',
  rows = 3,
  className,
}: {
  label?: string;
  rows?: number;
  className?: string;
}) {
  return (
    <div role="status" aria-live="polite" className={clsx('gen-stage p-4 sm:p-5', className)}>
      <span className="sr-only">{label}</span>
      <div className="relative z-[1]" aria-hidden="true">
        <div className="skeleton h-3 w-28" />
        <div className="mt-4 border-t border-line">
          {Array.from({ length: rows }).map((_, index) => (
            <div
              key={index}
              className="flex items-center gap-3 border-b border-line py-3 last:border-b-0"
            >
              <div className="skeleton size-8 shrink-0" />
              <div className="grid min-w-0 flex-1 gap-2">
                <div className="skeleton h-2.5 w-1/2 max-w-[220px]" />
                <div className="skeleton h-2 w-1/3 max-w-[140px]" />
              </div>
              <div className="skeleton hidden h-2.5 w-14 sm:block" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  const palette = [
    'bg-aka-soft text-aka-ink',
    'bg-ao-soft text-ao-ink',
    'bg-jade-soft text-jade-ink',
    'bg-gold-soft text-gold-ink',
    'bg-kata-soft text-kata-ink',
  ];
  let hash = 0;
  for (const char of name) hash = (hash + char.charCodeAt(0)) % palette.length;
  const sizes = { sm: 'size-8 text-[11px]', md: 'size-10 text-xs', lg: 'size-12 text-sm' };
  return (
    <span
      className={clsx(
        'grid shrink-0 place-items-center rounded-[4px] font-bold tnum',
        palette[hash],
        sizes[size],
      )}
      aria-hidden="true"
    >
      {initials || '?'}
    </span>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  const safe = Math.max(0, Math.min(100, value));
  return (
    <div
      className={clsx('h-1 overflow-hidden bg-surface-3', className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(safe)}
    >
      <div
        className="h-full bg-jade transition-[width] duration-500 ease-out"
        style={{ width: `${safe}%` }}
      />
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={clsx('h-px bg-line', className)} aria-hidden="true" />;
}
