import { useEffect, useRef, useState } from 'react';

export const DEFAULT_CHARS_PER_SECOND = 120;
const CATCH_UP_WINDOW_MS = 380;
const SNAP_LOOKAHEAD_CHARS = 16;
const STALLED_FRAME_FALLBACK_MS = 100;

/**
 * Advances the revealed character count toward `targetLength` at `charsPerSecond`,
 * smoothly accelerating when the streaming backlog exceeds the catch-up window so
 * fast models stay responsive without dumping whole paragraphs at once.
 */
export function computeNextRevealedLength(
  currentLength: number,
  targetLength: number,
  elapsedMs: number,
  charsPerSecond: number = DEFAULT_CHARS_PER_SECOND,
): number {
  if (targetLength <= currentLength) {
    return targetLength;
  }
  if (elapsedMs <= 0 || charsPerSecond <= 0) {
    return currentLength;
  }
  const backlog = targetLength - currentLength;
  const catchUpRate = (backlog / CATCH_UP_WINDOW_MS) * 1000;
  const effectiveRate = Math.max(charsPerSecond, catchUpRate);
  const step = Math.max(1, Math.floor((elapsedMs / 1000) * effectiveRate));
  const rawNext = Math.min(targetLength, currentLength + step);
  return rawNext;
}

export function snapToWordBoundary(text: string, candidateLength: number): number {
  if (candidateLength >= text.length) {
    return text.length;
  }
  if (candidateLength <= 0) {
    return 0;
  }
  const ch = text[candidateLength];
  if (!ch || /\s/.test(ch)) {
    return candidateLength;
  }
  const limit = Math.min(text.length, candidateLength + SNAP_LOOKAHEAD_CHARS);
  for (let i = candidateLength; i < limit; i++) {
    if (/\s/.test(text[i] ?? '')) {
      return i;
    }
  }
  return candidateLength;
}

export function useStreamingReveal(
  content: string,
  isStreaming: boolean,
  charsPerSecond: number = DEFAULT_CHARS_PER_SECOND,
): string {
  const [revealedCount, setRevealedCount] = useState<number>(() =>
    isStreaming ? Math.min(content.length, 0) : content.length,
  );
  const revealedRef = useRef<number>(revealedCount);
  const lastFrameRef = useRef<number | null>(null);

  revealedRef.current = revealedCount;

  useEffect(() => {
    if (!isStreaming) {
      lastFrameRef.current = null;
      if (revealedRef.current !== content.length) {
        setRevealedCount(content.length);
      }
      return;
    }

    if (content.length < revealedRef.current) {
      setRevealedCount(content.length);
      return;
    }

    if (revealedRef.current >= content.length) {
      return;
    }

    let rafId = 0;
    let fallbackTimerId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const clearScheduled = () => {
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (fallbackTimerId !== null) {
        clearTimeout(fallbackTimerId);
        fallbackTimerId = null;
      }
    };

    const scheduleNext = () => {
      if (cancelled) return;
      rafId = requestAnimationFrame(tick);
      fallbackTimerId = setTimeout(() => {
        tick(performance.now());
      }, STALLED_FRAME_FALLBACK_MS);
    };

    const tick = (now: number) => {
      if (cancelled) return;
      clearScheduled();
      const prev = lastFrameRef.current ?? now;
      const elapsedMs = Math.max(16, now - prev);
      lastFrameRef.current = now;

      const rawNext = computeNextRevealedLength(
        revealedRef.current,
        content.length,
        elapsedMs,
        charsPerSecond,
      );
      const snapped = snapToWordBoundary(content, rawNext);
      if (snapped !== revealedRef.current) {
        revealedRef.current = snapped;
        setRevealedCount(snapped);
      }
      if (snapped < content.length) {
        scheduleNext();
      } else {
        lastFrameRef.current = null;
      }
    };

    scheduleNext();
    return () => {
      cancelled = true;
      clearScheduled();
    };
  }, [content, isStreaming, charsPerSecond]);

  return isStreaming ? content.slice(0, revealedCount) : content;
}
