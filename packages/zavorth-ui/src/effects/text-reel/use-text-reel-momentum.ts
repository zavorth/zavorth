import { useEffect, useRef, useState, type RefObject } from 'react';

/** Pixels per 60 fps frame when nothing is scrolling. */
const CRUISE_SPEED = 0.6;
/** Fastest the reel moves while the page is scrolling. */
const MAX_BOOST = 12;
/** How long the boost survives after the last scroll event, in milliseconds. */
const SETTLE_MS = 140;
/** How quickly the current speed chases the wanted one. */
const EASE = 0.14;

const wrap = (value: number, min: number, max: number): number => {
  const range = max - min;
  if (range <= 0) return min;
  return ((((value - min) % range) + range) % range) + min;
};

export interface TextReelMomentum {
  /** The clipping window that measures the visible height. */
  readonly viewportRef: RefObject<HTMLDivElement | null>;
  /** The moving column. */
  readonly trackRef: RefObject<HTMLDivElement | null>;
  /** The first copy, whose height is the loop distance. */
  readonly contentRef: RefObject<HTMLDivElement | null>;
  /** How many copies are needed to fill the window without a seam. */
  readonly copies: number;
}

/**
 * Drives a vertical text loop whose speed follows the page scroll.
 *
 * The reel is one column of copies translated on the Y axis. Its offset is
 * wrapped inside the height of a single copy, which makes the loop seamless;
 * scrolling only changes the wanted speed, and the current speed eases
 * toward it so the motion never jumps.
 */
export function useTextReelMomentum(enabled: boolean): TextReelMomentum {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [copies, setCopies] = useState(2);

  useEffect(() => {
    if (!enabled) return;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    const content = contentRef.current;
    if (!viewport || !track || !content) return;
    if (typeof ResizeObserver === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let offset = 0;
    let velocity = CRUISE_SPEED;
    let target = CRUISE_SPEED;
    let distance = 0;
    let frame = 0;
    let settleTimer = 0;
    let lastFrame = performance.now();

    const measure = (): void => {
      distance = content.offsetHeight;
      if (distance <= 0) return;
      const needed = Math.max(2, Math.ceil(viewport.offsetHeight / distance) + 2);
      setCopies((current) => (current === needed ? current : needed));
      offset = wrap(offset, -distance, 0);
    };

    const accelerate = (delta: number): void => {
      if (delta === 0) return;
      const direction = delta > 0 ? -1 : 1;
      target = direction * Math.min(MAX_BOOST, CRUISE_SPEED + Math.abs(delta) ** 1.2 * 0.08);
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        target = direction * CRUISE_SPEED;
      }, SETTLE_MS);
    };

    let lastScroll = window.scrollY;
    const onWheel = (event: WheelEvent): void => accelerate(event.deltaY);
    const onScroll = (): void => {
      const next = window.scrollY;
      accelerate(next - lastScroll);
      lastScroll = next;
    };

    const tick = (now: number): void => {
      const step = Math.min(64, now - lastFrame) / (1000 / 60);
      lastFrame = now;
      velocity += (target - velocity) * EASE;
      offset = wrap(offset + velocity * step, -distance, 0);
      track.style.transform = `translate3d(0, ${offset}px, 0)`;
      frame = requestAnimationFrame(tick);
    };

    measure();
    frame = requestAnimationFrame(tick);
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    observer.observe(viewport);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      observer.disconnect();
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('scroll', onScroll);
      track.style.transform = '';
    };
  }, [enabled]);

  return { viewportRef, trackRef, contentRef, copies };
}
