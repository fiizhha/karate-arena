import {
  Children,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Section with a horizontally scrolling, scroll-snapping strip of cards.
 * Touch users swipe card by card while the next card peeks in from the edge;
 * pointer and keyboard users get previous/next controls in the header once
 * the strip overflows.
 */
export function SnapSection({
  title,
  description,
  meta,
  label,
  children,
  className,
}: {
  title: string;
  description?: string;
  /** Short status or count shown beside the controls. */
  meta?: ReactNode;
  /** Accessible name of the scrollable strip. */
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const trackId = useId();
  const [edges, setEdges] = useState({ prev: false, next: false });

  const measure = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const prev = el.scrollLeft > 2;
    const next = el.scrollLeft < max - 2;
    setEdges((current) =>
      current.prev === prev && current.next === next ? current : { prev, next },
    );
  }, []);

  useEffect(() => {
    measure();
    const el = trackRef.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  // Live updates can replace the cards without resizing the strip itself.
  useEffect(() => {
    measure();
  });

  const step = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const first = el.firstElementChild as HTMLElement | null;
    const gap = Number.parseFloat(getComputedStyle(el).columnGap) || 0;
    const distance = (first?.getBoundingClientRect().width ?? 320) + gap;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: direction * distance, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  const single = Children.count(children) <= 1;
  const overflowing = edges.prev || edges.next;

  return (
    <section className={clsx('min-w-0', className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1.5 border-b border-line pb-3">
        <div className="min-w-0">
          <h2 className="break-words font-display text-[21px] font-semibold uppercase leading-none text-fg">
            {title}
          </h2>
          {description ? <p className="mt-1 text-[12px] text-muted">{description}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {meta}
          {overflowing ? (
            <div className="hidden items-center gap-1 sm:flex">
              <button
                type="button"
                className="icon-button size-9"
                onClick={() => step(-1)}
                disabled={!edges.prev}
                aria-controls={trackId}
                aria-label={`Geser ${label} ke kiri`}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-button size-9"
                onClick={() => step(1)}
                disabled={!edges.next}
                aria-controls={trackId}
                aria-label={`Geser ${label} ke kanan`}
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
      </div>
      <div
        id={trackId}
        ref={trackRef}
        role="region"
        aria-roledescription="carousel"
        aria-label={label}
        tabIndex={0}
        data-single={single ? 'true' : undefined}
        onScroll={measure}
        className="snap-row -mx-4 mt-3 scroll-pl-4 px-4 pb-1 sm:-mx-6 sm:scroll-pl-6 sm:px-6"
      >
        {children}
      </div>
    </section>
  );
}
