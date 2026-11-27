import { atom } from 'nanostores';

/**
 * The surfaces the desktop shell can show.
 *
 * One window shows one surface at a time. The registry lives with the shell
 * because the shell owns it: the feature buses say what they are, the shell
 * decides which one is on screen.
 */
export type DesktopSurface =
  | 'workspace'
  | 'onboarding'
  | 'marketplace'
  | 'bots'
  | 'codex'
  | 'settings';

/** The surface on screen. */
export const activeSurfaceStore = atom<DesktopSurface>('workspace');
export const previousSurfaceStore = atom<DesktopSurface>('workspace');

/**
 * Shows a surface.
 *
 * @param surface - The surface to show.
 */
export function openSurface(surface: DesktopSurface): void {
  if (surface === 'settings' || surface === 'onboarding') {
    const current = activeSurfaceStore.get();
    if (current !== surface) {
      previousSurfaceStore.set(current);
    }
  }
  activeSurfaceStore.set(surface);
}

/**
 * Goes back to the previous surface or workspace.
 */
export function closeSurface(): void {
  const prev = previousSurfaceStore.get();
  activeSurfaceStore.set(
    prev === 'settings' || prev === 'onboarding' ? 'workspace' : prev,
  );
}

/**
 * Opens onboarding when requested via query parameters (`?surface=onboarding` or `?onboarding=1`).
 */
export function openOnboardingFromLink(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  const surfaceParam = params.get('surface')?.trim().toLowerCase();
  const onboardingParam = params.get('onboarding')?.trim().toLowerCase();
  if (surfaceParam === 'onboarding' || onboardingParam === '1') {
    openSurface('onboarding');
    return true;
  }
  return false;
}
