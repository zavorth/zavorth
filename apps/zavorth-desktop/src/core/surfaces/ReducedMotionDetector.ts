import { atom } from 'nanostores';

export function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const reducedMotionStore = atom<boolean>(isReducedMotionPreferred());

/**
 * Initializes listeners for OS-level prefers-reduced-motion media query changes.
 * Returns unsubscribe disposer callback.
 */
export function initReducedMotionListener(): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }

  const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const listener = (event: MediaQueryListEvent) => {
    reducedMotionStore.set(event.matches);
  };

  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', listener);
    return () => mediaQuery.removeEventListener('change', listener);
  }

  return () => {};
}
