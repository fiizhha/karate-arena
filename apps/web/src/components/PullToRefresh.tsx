import { useEffect, useRef, useState } from 'react';
import { ArrowDown, Loader2 } from 'lucide-react';
import clsx from 'clsx';

type PullPhase = 'idle' | 'pulling' | 'ready' | 'refreshing';

const MAX_PULL = 112;
const THRESHOLD = 64;
const RESISTANCE = 0.55;
const MIN_REFRESH_MS = 450;

/**
 * Custom pull-to-refresh gesture (not the browser's native reload). While the
 * page is at the very top, dragging down with one finger moves the indicator;
 * releasing past the threshold awaits `onRefresh` and then hides it again.
 *
 * Native overscroll is suppressed in CSS (`overscroll-behavior-y: contain` on
 * html/body) and the active touch move is `preventDefault`-ed here, so the
 * browser pull-to-refresh never competes with this gesture.
 */
export function PullToRefresh({ onRefresh }: { onRefresh: () => Promise<unknown> | unknown }) {
  const [phase, setPhase] = useState<PullPhase>('idle');
  const [distance, setDistance] = useState(0);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const stateRef = useRef<{
    tracking: boolean;
    startX: number;
    startY: number;
    distance: number;
    phase: PullPhase;
  }>({ tracking: false, startX: 0, startY: 0, distance: 0, phase: 'idle' });

  useEffect(() => {
    const state = stateRef.current;

    const isBlockedTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof Element)) return false;
      if (target.closest('[role="dialog"], [data-no-pull-refresh]')) return true;
      if (document.body.style.overflow === 'hidden') return true;
      return false;
    };

    const apply = (nextPhase: PullPhase, nextDistance: number) => {
      state.phase = nextPhase;
      state.distance = nextDistance;
      setPhase(nextPhase);
      setDistance(nextDistance);
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      if (window.scrollY > 0.5) return;
      if (state.phase === 'refreshing') return;
      if (isBlockedTarget(event.target)) return;
      const touch = event.touches[0];
      if (!touch) return;
      state.tracking = true;
      state.startX = touch.clientX;
      state.startY = touch.clientY;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!state.tracking || state.phase === 'refreshing') return;
      const touch = event.touches[0];
      if (!touch) return;
      const deltaY = touch.clientY - state.startY;
      const deltaX = Math.abs(touch.clientX - state.startX);
      // Only a mostly-vertical downward drag while the page is still at the top.
      if (deltaY <= 0 || deltaY < deltaX || window.scrollY > 0.5) {
        if (state.distance > 0) apply('idle', 0);
        return;
      }
      // Keep the browser from triggering its own overscroll / pull-to-refresh.
      if (event.cancelable) event.preventDefault();
      const next = Math.min(MAX_PULL, deltaY * RESISTANCE);
      apply(next >= THRESHOLD ? 'ready' : 'pulling', next);
    };

    const finish = () => {
      if (!state.tracking) return;
      state.tracking = false;
      if (state.phase === 'refreshing') return;
      if (state.distance < THRESHOLD) {
        apply('idle', 0);
        return;
      }
      state.phase = 'refreshing';
      state.distance = THRESHOLD;
      setPhase('refreshing');
      setDistance(THRESHOLD);
      const startedAt = Date.now();
      Promise.resolve()
        .then(() => onRefreshRef.current())
        .catch(() => undefined)
        .finally(() => {
          const remaining = Math.max(0, MIN_REFRESH_MS - (Date.now() - startedAt));
          window.setTimeout(() => {
            if (state.phase !== 'refreshing') return;
            apply('idle', 0);
          }, remaining);
        });
    };

    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', finish, { passive: true });
    document.addEventListener('touchcancel', finish, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', finish);
      document.removeEventListener('touchcancel', finish);
    };
  }, []);

  const refreshing = phase === 'refreshing';
  const visible = phase !== 'idle';
  const reveal = refreshing ? 1 : Math.min(1, distance / THRESHOLD);
  const label = refreshing
    ? 'Memperbarui…'
    : phase === 'ready'
      ? 'Lepas untuk memperbarui'
      : 'Tarik untuk memperbarui';
  // Hidden above the viewport (-60px) until the user starts pulling.
  const translateY = Math.round(-60 + reveal * 60);

  return (
    <div
      data-no-pull-refresh
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex justify-center px-4"
      style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 8px)' }}
      aria-hidden={!visible}
    >
      <div
        role="status"
        aria-live="polite"
        data-phase={phase}
        className={clsx(
          'inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-[12px] font-semibold text-fg shadow-[0_10px_30px_-12px_rgba(0,0,0,0.45)]',
          refreshing ? '' : 'transition-transform duration-200 ease-out',
        )}
        style={{ transform: `translate3d(0, ${translateY}px, 0)` }}
      >
        {refreshing ? (
          <Loader2 className="size-4 shrink-0 animate-spin text-aka-text" aria-hidden="true" />
        ) : (
          <ArrowDown
            className={clsx(
              'size-4 shrink-0 text-aka-text transition-transform duration-150',
              phase === 'ready' ? 'rotate-180' : '',
            )}
            aria-hidden="true"
          />
        )}
        <span className="whitespace-nowrap">{label}</span>
      </div>
    </div>
  );
}
