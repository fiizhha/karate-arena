import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import clsx from 'clsx';

type ToastTone = 'success' | 'error' | 'info';

interface Toast {
  id: string;
  message: string;
  description?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  toast: (message: string, options?: { tone?: ToastTone; description?: string }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_STYLES: Record<ToastTone, { icon: typeof Info; ring: string; iconClass: string }> = {
  success: { icon: CheckCircle2, ring: 'ring-emerald-200', iconClass: 'text-emerald-600' },
  error: { icon: TriangleAlert, ring: 'ring-red-200', iconClass: 'text-aka' },
  info: { icon: Info, ring: 'ring-sky-200', iconClass: 'text-ao' },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback<ToastContextValue['toast']>((message, options) => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const item: Toast = {
      id,
      message,
      description: options?.description,
      tone: options?.tone ?? 'info',
    };
    setItems((current) => [...current.slice(-3), item]);
    window.setTimeout(() => {
      setItems((current) => current.filter((entry) => entry.id !== id));
    }, 4200);
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 left-4 right-4 z-[100] flex flex-col gap-2 sm:left-auto sm:w-[380px]">
        {items.map((item) => {
          const tone = TONE_STYLES[item.tone];
          const Icon = tone.icon;
          return (
            <div
              key={item.id}
              className={clsx(
                'pointer-events-auto animate-rise rounded-2xl bg-white p-4 shadow-xl ring-1',
                tone.ring,
              )}
              role="status"
            >
              <div className="flex items-start gap-3">
                <Icon className={clsx('mt-0.5 size-5 shrink-0', tone.iconClass)} />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold text-ink">{item.message}</p>
                  {item.description ? (
                    <p className="mt-1 break-words text-xs leading-relaxed text-slate-600">
                      {item.description}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  aria-label="Tutup notifikasi"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast harus dipakai di dalam ToastProvider.');
  return context;
}
