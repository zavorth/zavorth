import { atom } from 'nanostores';

/**
 * The surfaces the desktop shell can show.
 *
 * One window shows one surface at a time. The registry lives with the shell
 * because the shell owns it: the feature buses say what they are, the shell
 * decides which one is on screen.
 */
export type DesktopSurface = 'workspace' | 'marketplace' | 'bots' | 'scheduled' | 'settings';

/** The surface on screen. */
export const activeSurfaceStore = atom<DesktopSurface>('workspace');
export const previousSurfaceStore = atom<DesktopSurface>('workspace');

/**
 * Shows a surface.
 *
 * @param surface - The surface to show.
 */
export function openSurface(surface: DesktopSurface): void {
  if (surface === 'settings') {
    const current = activeSurfaceStore.get();
    if (current !== 'settings') {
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
  activeSurfaceStore.set(prev === 'settings' ? 'workspace' : prev);
}
