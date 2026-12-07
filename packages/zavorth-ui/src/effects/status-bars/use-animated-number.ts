import { useEffect, useRef, useState } from 'react';

/**
 * Eases a number toward its next value.
 *
 * The first render shows the value as given; later changes animate with a
 * cubic ease-out. When `enabled` is false the value is shown immediately,
 * which is what reduced-motion users get.
 */
export function useAnimatedNumber(value: number | null, enabled: boolean): number | null {
  const [display, setDisplay] = useState<number | null>(value);
  const currentRef = useRef<number | null>(value);
  const frameRef = useRef(0);

  useEffect(() => {
    if (value === null) {
      currentRef.current = null;
      setDisplay(null);
      return;
    }
    if (!enabled) {
      currentRef.current = value;
      setDisplay(value);
      return;
    }

    const from = currentRef.current ?? value;
    const startedAt = performance.now();
    const durationMs = 420;

    const step = (now: number): void => {
      const progress = Math.min(1, (now - startedAt) / durationMs);
      const eased = 1 - (1 - progress) ** 3;
      const next = from + (value - from) * eased;
      currentRef.current = next;
      setDisplay(next);
      if (progress < 1) frameRef.current = requestAnimationFrame(step);
    };

    frameRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameRef.current);
  }, [value, enabled]);

  return display;
}
