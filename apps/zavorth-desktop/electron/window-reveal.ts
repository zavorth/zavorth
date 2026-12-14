/**
 * Window reveal with a paint fallback.
 *
 * `ready-to-show` can never fire on some Linux/VM setups, leaving a
 * created window permanently hidden. The controller reveals on the first
 * signal and arms a timed fallback on load-finish, so the window becomes
 * visible either way — exactly once.
 */

export interface WindowRevealTarget {
  isDestroyed: () => boolean;
  isVisible: () => boolean;
  show: () => void;
}

export interface WindowRevealOptions {
  readonly onRevealed?: () => void;
  readonly delayMs?: number;
  readonly setTimer?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  readonly clearTimer?: (timer: ReturnType<typeof setTimeout>) => void;
}

export const WINDOW_REVEAL_FALLBACK_MS = 4_000;

export interface WindowRevealController {
  readonly reveal: () => boolean;
  readonly scheduleFallback: () => void;
  readonly dispose: () => void;
}

export function createWindowRevealController(
  target: WindowRevealTarget,
  {
    onRevealed = () => undefined,
    delayMs = WINDOW_REVEAL_FALLBACK_MS,
    setTimer = (callback, delay) => setTimeout(callback, delay),
    clearTimer = (timer) => clearTimeout(timer),
  }: WindowRevealOptions = {},
): WindowRevealController {
  let disposed = false;
  let revealed = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  const cancelFallback = (): void => {
    if (fallbackTimer === null) {
      return;
    }
    clearTimer(fallbackTimer);
    fallbackTimer = null;
  };

  const reveal = (): boolean => {
    if (disposed || revealed || target.isDestroyed()) {
      return false;
    }

    revealed = true;
    cancelFallback();

    if (!target.isVisible()) {
      target.show();
    }

    onRevealed();
    return true;
  };

  const scheduleFallback = (): void => {
    if (disposed || revealed || fallbackTimer !== null || target.isDestroyed()) {
      return;
    }

    fallbackTimer = setTimer(() => {
      fallbackTimer = null;
      reveal();
    }, delayMs);
  };

  const dispose = (): void => {
    disposed = true;
    cancelFallback();
  };

  return { dispose, reveal, scheduleFallback };
}
