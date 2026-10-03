/**
 * Pure geometric and spatial calculations for the Zavorth Dynamic Island.
 * Zero-dependency, testable, cross-platform bounds and hit testing.
 */

export const ISLAND_PANEL_WIDTH = 720;
export const ISLAND_PANEL_HEIGHT = 320;
export const ISLAND_STRIP_WIDTH = 240;
export const ISLAND_STRIP_HEIGHT = 6;
export const ISLAND_HIT_MARGIN = 14;

export type IslandMode = 'strip' | 'panel' | 'pinned';

export interface DisplayLike {
  bounds: {
    height: number;
    width: number;
    x: number;
    y: number;
  };
  internal?: boolean;
}

export interface IslandRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function selectIslandDisplay<T extends DisplayLike>(displays: T[], primary: T): T {
  // Prefer internal built-in panel (e.g. MacBook notch display or primary laptop screen)
  return displays.find((d) => d.internal === true) ?? primary;
}

/**
 * Calculates window bounds centered at the top of the target display.
 */
export function islandWindowBounds(display: DisplayLike, expanded: boolean = false) {
  const w = expanded ? ISLAND_PANEL_WIDTH : ISLAND_STRIP_WIDTH;
  const h = expanded ? ISLAND_PANEL_HEIGHT : ISLAND_STRIP_HEIGHT;

  return {
    width: w,
    height: h,
    x: Math.round(display.bounds.x + (display.bounds.width - w) / 2),
    y: Math.round(display.bounds.y),
  };
}

/**
 * Fast hit-test executed on cursor tick to determine if cursor is interacting with the island.
 * Evaluates whether cursor coordinates fall within the island shape + 14px safety margin.
 */
export function islandAcceptsCursor(
  rect: IslandRect,
  cursorX: number,
  cursorY: number,
  margin: number = ISLAND_HIT_MARGIN,
): boolean {
  if (rect.w <= 0 || rect.h <= 0) return false;

  const minX = rect.x - margin;
  const maxX = rect.x + rect.w + margin;
  const minY = rect.y;
  const maxY = rect.y + rect.h + margin;

  return cursorX >= minX && cursorX <= maxX && cursorY >= minY && cursorY <= maxY;
}
