/**
 * Pure geometric and spatial calculations for the Zavorth Dynamic Island.
 * Zero-dependency, testable, cross-platform bounds and hit testing.
 */

export const ISLAND_PANEL_WIDTH = 720;
export const ISLAND_PANEL_HEIGHT = 320;
export const ISLAND_STRIP_WIDTH = 300;
export const ISLAND_STRIP_HEIGHT = 36;
export const ISLAND_HIT_MARGIN = 16;

export const ISLAND_WINDOW_WIDTH = 720;
export const ISLAND_WINDOW_HEIGHT = 340;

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
  // Prefer internal built-in panel (primary laptop screen)
  return displays.find((d) => d.internal === true) ?? primary;
}

/**
 * Calculates window bounds centered at the top of the target display.
 * Expanded flag is preserved for backward compatibility.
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
 * Stable full-frame window bounds that eliminate resize stutter/flicker.
 */
export function islandStableWindowBounds(display: DisplayLike) {
  return {
    width: ISLAND_WINDOW_WIDTH,
    height: ISLAND_WINDOW_HEIGHT,
    x: Math.round(display.bounds.x + (display.bounds.width - ISLAND_WINDOW_WIDTH) / 2),
    y: Math.round(display.bounds.y),
  };
}

/**
 * Fast hit-test executed on cursor tick to determine if cursor is interacting with the island.
 * Evaluates whether cursor coordinates fall within the island shape + safety margin.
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
  const minY = 0;
  const maxY = rect.y + rect.h + margin;

  return cursorX >= minX && cursorX <= maxX && cursorY >= minY && cursorY <= maxY;
}

/**
 * Deterministic spatial hit testing within stable window coordinates.
 */
export function islandHitTest(
  mode: IslandMode,
  windowWidth: number,
  relX: number,
  relY: number,
  margin: number = ISLAND_HIT_MARGIN,
): boolean {
  if (relY < 0) return false;

  if (mode === 'panel' || mode === 'pinned') {
    return relX >= -margin && relX <= windowWidth + margin && relY <= ISLAND_PANEL_HEIGHT + margin;
  }

  // Strip mode: centered capsule
  const stripLeft = (windowWidth - ISLAND_STRIP_WIDTH) / 2;
  const stripRight = stripLeft + ISLAND_STRIP_WIDTH;
  const stripBottom = ISLAND_STRIP_HEIGHT;

  return relX >= stripLeft - margin && relX <= stripRight + margin && relY <= stripBottom + margin;
}
