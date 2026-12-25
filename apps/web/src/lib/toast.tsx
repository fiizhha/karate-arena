import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';

type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  message: string;
  description?: string;
  tone: ToastTone;
  leaving?: boolean;
}

interface ToastContextValue {
  toast: (message: string, options?: { tone?: ToastTone; description?: string }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_STYLES: Record<ToastTone, { icon: typeof Info; iconClass: string }> = {
  success: { icon: CheckCircle2, iconClass: 'text-jade-text' },
  error: { icon: TriangleAlert, iconClass: 'text-aka-text' },
  info: { icon: Info, iconClass: 'text-ao-text' },
};

function ToastView({ item, onDismiss }: { item: ToastItem; onDismiss: (id: string) => void }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const tone = TONE_STYLES[item.tone];
  const Icon = tone.icon;

  return (
    <div
      className="toast-item"
      data-state={open && !item.leaving ? 'open' : 'closed'}
      data-tone={item.tone}
      role={item.tone === 'error' ? 'alert' : 'status'}
    >
      <Icon className={`mt-0.5 size-5 shrink-0 ${tone.iconClass}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="break-words text-[13.5px] font-semibold leading-snug text-fg">{item.message}</p>
        {item.description ? (
          <p className="mt-1 break-words text-[12.5px] leading-relaxed text-muted">{item.description}</p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        className="-mr-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-[4px] text-muted transition-colors hover:bg-surface-3 hover:text-fg"
        aria-label="Tutup notifikasi"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, leaving: true } : item)));
    window.setTimeout(() => {
      setItems((current) => current.filter((item) => item.id !== id));
    }, 280);
  }, []);

  const toast = useCallback<ToastContextValue['toast']>(
    (message, options) => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const item: ToastItem = {
        id,
        message,
        description: options?.description,
        tone: options?.tone ?? 'info',
      };
      setItems((current) => [...current.slice(-3), item]);
      window.setTimeout(() => dismiss(id), 4800);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed bottom-4 left-4 right-4 z-[100] flex flex-col gap-2.5 sm:left-auto sm:w-[390px]"
        aria-live="polite"
      >
        {items.map((item) => (
          <ToastView key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast harus dipakai di dalam ToastProvider.');
  return context;
}
