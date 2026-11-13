import { atom } from 'nanostores';

/**
 * The surfaces the desktop shell can show.
 *
 * One window shows one surface at a time. The registry lives with the shell
 * because the shell owns it: the feature buses say what they are, the shell
 * decides which one is on screen.
 */
export type DesktopSurface = 'workspace' | 'marketplace' | 'bots' | 'settings';

/** The surface on screen. */
export const activeSurfaceStore = atom<DesktopSurface>('workspace');

/**
 * Shows a surface.
 *
 * @param surface - The surface to show.
 */
export function openSurface(surface: DesktopSurface): void {
  activeSurfaceStore.set(surface);
}

/**
 * Goes back to the workspace.
 *
 * Every surface that is not the workspace is a detour from it, and every
 * detour ends the same way.
 */
export function closeSurface(): void {
  activeSurfaceStore.set('workspace');
}
