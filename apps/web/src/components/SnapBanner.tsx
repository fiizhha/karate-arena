import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface SnapBannerSlide {
  /** Stable key; keeping it preserves the slide node across live updates. */
  id: string;
  /** Short slide name used by the dots, arrows, and slide label. */
  title: string;
  /** Optional classes on the slide wrapper, e.g. a minimum height. */
  className?: string;
  content: ReactNode;
}

/**
 * Full-width banner carousel: one slide per view with horizontal scroll-snap.
 * Touch users swipe slide by slide; dots jump directly and desktop users get
 * previous/next controls. Arrow keys move between slides while the track
 * itself has focus (a slide can host its own keyboard-scrollable content).
 * A single slide renders as a plain banner without carousel controls.
 */
export function SnapBanner({
  label,
  slides,
  className,
}: {
  /** Accessible name of the carousel region. */
  label: string;
  slides: SnapBannerSlide[];
  className?: string;
}) {
  const count = slides.length;
  const trackRef = useRef<HTMLDivElement>(null);
  const trackId = useId();
  const activeRef = useRef(0);
  const [active, setActive] = useState(0);

  const syncActive = useCallback(() => {
    const el = trackRef.current;
    if (!el || el.clientWidth === 0) return;
    const next = Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / el.clientWidth)));
    if (next !== activeRef.current) {
      activeRef.current = next;
      setActive(next);
    }
  }, [count]);

  // Live updates can add or remove slides; keep the active index in range and
  // reset when the banner collapses to a single static slide.
  useEffect(() => {
    if (count < 2) {
      if (activeRef.current !== 0) {
        activeRef.current = 0;
        setActive(0);
      }
      return;
    }
    if (activeRef.current > count - 1) {
      activeRef.current = count - 1;
      setActive(count - 1);
    }
  }, [count]);

  // A viewport resize changes the slide width; stay on the active slide.
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const align = () => {
      if (el.clientWidth > 0) {
        el.scrollTo({ left: activeRef.current * el.clientWidth, behavior: 'auto' });
      }
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(el);
    return () => observer.disconnect();
  }, [count]);

  const goTo = useCallback(
    (index: number) => {
      const el = trackRef.current;
      if (!el || count < 2) return;
      const next = ((index % count) + count) % count;
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollTo({
        left: next * el.clientWidth,
        behavior: reduceMotion ? 'auto' : 'smooth',
      });
    },
    [count],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    // Arrow keys steer slides only while the track itself has focus. Inside a
    // slide (e.g. a scrollable list) they belong to that content, so stop the
    // browser from scrolling the track horizontally when the slide cannot.
    if (event.target !== event.currentTarget) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    goTo(activeRef.current + (event.key === 'ArrowLeft' ? -1 : 1));
  };

  if (count === 0) return null;

  if (count === 1) {
    const [slide] = slides;
    return <div className={clsx('min-w-0', className)}>{slide?.content}</div>;
  }

  return (
    <div className={clsx('min-w-0', className)}>
      <div
        id={trackId}
        ref={trackRef}
        role="region"
        aria-roledescription="carousel"
        aria-label={label}
        tabIndex={0}
        onScroll={syncActive}
        onKeyDown={onKeyDown}
        className="snap-banner"
      >
        {slides.map((slide, index) => (
          <div
            key={slide.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${index + 1} dari ${count}: ${slide.title}`}
            className={clsx('min-w-0', slide.className)}
          >
            {slide.content}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <div className="flex items-center" role="group" aria-label="Pilih slide banner">
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => goTo(index)}
                aria-label={`Slide ${index + 1}: ${slide.title}`}
                aria-current={index === active ? 'true' : undefined}
                className="grid size-9 place-items-center rounded-full transition-colors hover:bg-surface-2"
              >
                <span
                  aria-hidden="true"
                  className={clsx(
                    'block h-1.5 rounded-full transition-[width,background-color] duration-200',
                    index === active ? 'w-5 bg-fg' : 'w-1.5 bg-faint',
                  )}
                />
              </button>
            ))}
          </div>
          <span
            aria-hidden="true"
            className="text-[11px] font-semibold uppercase leading-none tracking-[0.08em] text-muted tnum"
          >
            {active + 1} / {count}
          </span>
        </div>
        <div className="hidden items-center gap-1 sm:flex">
          <button
            type="button"
            className="icon-button size-9"
            onClick={() => goTo(active - 1)}
            aria-controls={trackId}
            aria-label={`Slide sebelumnya: ${slides[(active - 1 + count) % count]?.title ?? ''}`}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button size-9"
            onClick={() => goTo(active + 1)}
            aria-controls={trackId}
            aria-label={`Slide berikutnya: ${slides[(active + 1) % count]?.title ?? ''}`}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
