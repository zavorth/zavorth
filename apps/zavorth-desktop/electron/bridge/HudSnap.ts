/**
 * HUD snap-to-pointer geometry (Hermes pattern).
 *
 * Tap Ctrl+Shift+G from any app to park the HUD under the cursor: the
 * window origin is cursor − anchor×zoom (so the grab point stays under
 * the cursor at any UI zoom), then clamped so at least a 40px sliver of
 * the window stays inside the display work area.
 */

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface Rect2D {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Dimension2D {
  readonly width: number;
  readonly height: number;
}

/** Vertical anchor: the snap parks the HUD bar's composer center under the cursor. */
export const HUD_SNAP_ANCHOR_Y = 48;

const MINIMUM_ONSCREEN_MARGIN_PX = 40;

function saneZoomFactor(zoomFactor: number): number {
  return Number.isFinite(zoomFactor) && zoomFactor > 0 ? zoomFactor : 1;
}

/** Window origin for a cursor point and a grab anchor (CSS px, zoom-scaled). */
export function windowOriginForCursorAnchor(cursor: Point2D, anchor: Point2D, zoomFactor: number): Point2D {
  const scale = saneZoomFactor(zoomFactor);

  return {
    x: Math.round(cursor.x - anchor.x * scale),
    y: Math.round(cursor.y - anchor.y * scale),
  };
}

/** Clamp an origin so a minimum sliver of the window stays in the work area. */
export function clampHudOrigin(origin: Point2D, windowSize: Dimension2D, workArea: Rect2D): Point2D {
  const boundMaxX = workArea.x + workArea.width - MINIMUM_ONSCREEN_MARGIN_PX;
  const boundMinX = workArea.x + MINIMUM_ONSCREEN_MARGIN_PX - windowSize.width;
  const boundMaxY = workArea.y + workArea.height - MINIMUM_ONSCREEN_MARGIN_PX;
  const boundMinY = workArea.y + MINIMUM_ONSCREEN_MARGIN_PX - windowSize.height;

  return {
    x: Math.min(Math.max(origin.x, boundMinX), boundMaxX),
    y: Math.min(Math.max(origin.y, boundMinY), boundMaxY),
  };
}

/** Full snap: anchor origin under the cursor, clamped to the work area. */
export function snapHudBounds(
  cursor: Point2D,
  anchor: Point2D,
  windowSize: Dimension2D,
  zoomFactor: number,
  workArea: Rect2D,
): Point2D {
  return clampHudOrigin(windowOriginForCursorAnchor(cursor, anchor, zoomFactor), windowSize, workArea);
}
