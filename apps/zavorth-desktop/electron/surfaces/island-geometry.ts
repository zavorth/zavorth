export type IslandMode = 'strip' | 'panel' | 'pinned';
export type IslandEdgePosition = 'top' | 'left' | 'right' | 'bottom';

export const ISLAND_EDGE_FEEL_PX = 160;
export const ISLAND_EDGE_STRIP_THICKNESS_PX = 6;

export interface IslandRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ScreenSize {
  width: number;
  height: number;
  /** Display origin (Electron `Display.bounds.x`); defaults to 0 for back-compat with size-only callers. */
  x?: number;
  /** Display origin (Electron `Display.bounds.y`); defaults to 0 for back-compat with size-only callers. */
  y?: number;
}

export interface IslandWindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface IslandHitTestResult {
  forward: boolean;
  hitTest: boolean;
  reason: 'outside-rect' | 'hit-test-margin' | 'inside-rect';
}

export const ISLAND_OVERLAY_METRICS = {
  WIDTH: 720,
  HEIGHT: 320,
  TOP_OFFSET: 0,
  HIT_MARGIN: 14,
  WAKE_SENSOR_WIDTH: 240,
  WAKE_SENSOR_HEIGHT: 6,
} as const;

export function getCenteredIslandOverlayBounds(
  screenSize: ScreenSize,
  overlayWidth: number = ISLAND_OVERLAY_METRICS.WIDTH,
  overlayHeight: number = ISLAND_OVERLAY_METRICS.HEIGHT,
): IslandWindowBounds {
  const originX = screenSize.x ?? 0;
  const originY = screenSize.y ?? 0;
  const x = originX + Math.round((screenSize.width - overlayWidth) / 2);
  const y = originY + ISLAND_OVERLAY_METRICS.TOP_OFFSET;
  return { x, y, width: overlayWidth, height: overlayHeight };
}

/** Computes Island overlay window bounds anchored to any screen edge (top, left, right, bottom). */
export function getEdgeIslandOverlayBounds(
  screenSize: ScreenSize,
  edge: IslandEdgePosition = 'top',
  overlayWidth: number = ISLAND_OVERLAY_METRICS.WIDTH,
  overlayHeight: number = ISLAND_OVERLAY_METRICS.HEIGHT,
): IslandWindowBounds {
  const originX = screenSize.x ?? 0;
  const originY = screenSize.y ?? 0;
  switch (edge) {
    case 'bottom':
      return {
        x: originX + Math.round((screenSize.width - overlayWidth) / 2),
        y: originY + Math.max(0, screenSize.height - overlayHeight),
        width: overlayWidth,
        height: overlayHeight,
      };
    case 'left': {
      const sideW = Math.min(overlayWidth, 360);
      const sideH = Math.min(screenSize.height, 420);
      return {
        x: originX,
        y: originY + Math.round((screenSize.height - sideH) / 2),
        width: sideW,
        height: sideH,
      };
    }
    case 'right': {
      const sideW = Math.min(overlayWidth, 360);
      const sideH = Math.min(screenSize.height, 420);
      return {
        x: originX + Math.max(0, screenSize.width - sideW),
        y: originY + Math.round((screenSize.height - sideH) / 2),
        width: sideW,
        height: sideH,
      };
    }
    case 'top':
    default:
      return getCenteredIslandOverlayBounds(screenSize, overlayWidth, overlayHeight);
  }
}

/** Smoothly maps pointer distance to [0..1] proximity scale within the 160px magnetic edge feel zone. */
export function computeEdgeProximityScale(
  distancePx: number,
  feelRadiusPx: number = ISLAND_EDGE_FEEL_PX,
): number {
  if (distancePx <= 0) return 1;
  if (distancePx >= feelRadiusPx) return 0;
  return Number((1 - distancePx / feelRadiusPx).toFixed(3));
}

export function getIdleCollapsedIslandRect(
  overlayWidth: number = ISLAND_OVERLAY_METRICS.WIDTH,
): IslandRect {
  // 288 aligns with DockGeometry COMPACT_STAGE_WIDTH — the actual compact shell width (not the 184 collapsed slot).
  const pillW = 288;
  return {
    x: Math.round((overlayWidth - pillW) / 2),
    y: 0,
    w: pillW,
    h: 32,
  };
}

export function getExpandedDefaultIslandRect(
  overlayWidth: number = ISLAND_OVERLAY_METRICS.WIDTH,
): IslandRect {
  const pillW = 640;
  return {
    x: Math.round((overlayWidth - pillW) / 2),
    y: 0,
    w: pillW,
    h: 220,
  };
}

export function isPointInsideIslandRect(
  relX: number,
  relY: number,
  rect: IslandRect,
  margin: number = ISLAND_OVERLAY_METRICS.HIT_MARGIN,
): boolean {
  const wakeMinX = (ISLAND_OVERLAY_METRICS.WIDTH - ISLAND_OVERLAY_METRICS.WAKE_SENSOR_WIDTH) / 2;
  const wakeMaxX = wakeMinX + ISLAND_OVERLAY_METRICS.WAKE_SENSOR_WIDTH;
  if (relX >= wakeMinX && relX <= wakeMaxX && relY >= 0 && relY <= ISLAND_OVERLAY_METRICS.WAKE_SENSOR_HEIGHT) {
    return true;
  }

  return (
    relX >= rect.x - margin &&
    relX <= rect.x + rect.w + margin &&
    relY >= rect.y - margin &&
    relY <= rect.y + rect.h + margin
  );
}

export function computeClickThroughState(
  cursorScreenX: number,
  cursorScreenY: number,
  windowBounds: IslandWindowBounds,
  activeRect: IslandRect,
  margin: number = ISLAND_OVERLAY_METRICS.HIT_MARGIN,
): IslandHitTestResult {
  const relX = cursorScreenX - windowBounds.x;
  const relY = cursorScreenY - windowBounds.y;

  const isHit = isPointInsideIslandRect(relX, relY, activeRect, margin);
  if (isHit) {
    return {
      forward: false,
      hitTest: true,
      reason: 'inside-rect',
    };
  }

  return {
    forward: true,
    hitTest: false,
    reason: 'outside-rect',
  };
}
