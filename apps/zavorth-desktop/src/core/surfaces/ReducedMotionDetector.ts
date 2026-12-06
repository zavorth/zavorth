import { atom } from 'nanostores';

export function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const reducedMotionStore = atom<boolean>(isReducedMotionPreferred());
export const ambientMotionPausedStore = atom<boolean>(
  typeof document !== 'undefined' ? document.hidden : false,
);

function syncAmbientMotionAttribute(paused: boolean): void {
  if (typeof document === 'undefined') return;
  if (paused) {
    document.documentElement.setAttribute('data-ambient-motion', 'paused');
  } else {
    document.documentElement.removeAttribute('data-ambient-motion');
  }
}

function evaluateAmbientMotionPaused(): boolean {
  if (reducedMotionStore.get()) return true;
  if (typeof document !== 'undefined' && document.hidden) return true;
  if (typeof document !== 'undefined' && typeof document.hasFocus === 'function' && !document.hasFocus()) {
    return true;
  }
  return false;
}

/**
 * Initializes listeners for OS-level prefers-reduced-motion media query changes
 * and window visibility/focus ambient motion pausing.
 */
export function initReducedMotionListener(): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }

  const updateAmbientPaused = () => {
    const paused = evaluateAmbientMotionPaused();
    ambientMotionPausedStore.set(paused);
    syncAmbientMotionAttribute(paused);
  };

  const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mediaListener = (event: MediaQueryListEvent) => {
    reducedMotionStore.set(event.matches);
    updateAmbientPaused();
  };

  updateAmbientPaused();
  window.addEventListener('blur', updateAmbientPaused);
  window.addEventListener('focus', updateAmbientPaused);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', updateAmbientPaused);
  }
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', mediaListener);
  }

  return () => {
    window.removeEventListener('blur', updateAmbientPaused);
    window.removeEventListener('focus', updateAmbientPaused);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', updateAmbientPaused);
    }
    if (typeof mediaQuery.removeEventListener === 'function') {
      mediaQuery.removeEventListener('change', mediaListener);
    }
  };
}
