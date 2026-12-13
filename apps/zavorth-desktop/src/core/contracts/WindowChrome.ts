/**
 * Native window chrome contract.
 *
 * The main process owns the window and the renderer owns the theme, so both
 * sides need the same statement about which platforms draw their own window
 * controls and how tall that region is. The decision lives here so the two
 * processes cannot drift apart.
 */

/** Height, in CSS pixels, of the native window controls overlay. */
export const WINDOW_CONTROLS_OVERLAY_HEIGHT = 38;

/**
 * Placeholder colour for the window controls overlay.
 *
 * The overlay has to exist when the window is created, but its real colours
 * come from the design tokens and only the renderer can resolve those.
 * Electron accepts `#RRGGBBAA`, so a fully transparent colour paints nothing
 * until the renderer pushes the themed values.
 */
export const TRANSPARENT_OVERLAY_COLOR = '#00000000';

/**
 * True when the platform draws the window controls over the content.
 *
 * The desktop hides the system frame, so Windows and Linux need the controls
 * overlay to keep the window closable. macOS keeps its traffic lights when the
 * title bar is hidden.
 */
export function usesWindowControlsOverlay(platform: string): boolean {
  return platform === 'win32' || platform === 'linux';
}
