export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface ScreenDimension {
  readonly width: number;
  readonly height: number;
}

export interface ScreenRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CalculateBoundsOptions {
  readonly cursor: ScreenPoint;
  readonly surfaceDim: ScreenDimension;
  readonly workArea: ScreenRect;
  readonly padding?: number;
  readonly verticalOffset?: number;
}

export const COMPANION_COLLAPSED_DIMENSIONS: ScreenDimension = Object.freeze({
  width: 680,
  height: 84,
});

export const COMPANION_EXPANDED_DIMENSIONS: ScreenDimension = Object.freeze({
  width: 680,
  height: 520,
});

const DEFAULT_PADDING = 12;
const DEFAULT_VERTICAL_OFFSET = 16;

/**
 * Calculates cursor-adjacent window bounds clamped to display work area.
 */
export function calculateCompanionBounds(options: CalculateBoundsOptions): ScreenRect {
  const padding = options.padding ?? DEFAULT_PADDING;
  const offset = options.verticalOffset ?? DEFAULT_VERTICAL_OFFSET;

  const width = Math.min(options.surfaceDim.width, Math.max(1, options.workArea.width - 2 * padding));
  const height = Math.min(options.surfaceDim.height, Math.max(1, options.workArea.height - 2 * padding));

  const targetX = resolveHorizontalCoordinate(options.cursor.x, width, options.workArea, padding);
  const targetY = resolveVerticalCoordinate(options.cursor.y, height, options.workArea, offset, padding);

  return {
    x: Math.round(targetX),
    y: Math.round(targetY),
    width: Math.round(width),
    height: Math.round(height),
  };
}

function resolveHorizontalCoordinate(
  cursorX: number,
  width: number,
  workArea: ScreenRect,
  padding: number
): number {
  const centered = cursorX - Math.floor(width / 2);
  const minX = workArea.x + padding;
  const maxX = workArea.x + workArea.width - width - padding;

  if (minX >= maxX) {
    return minX;
  }
  return Math.max(minX, Math.min(centered, maxX));
}

function resolveVerticalCoordinate(
  cursorY: number,
  height: number,
  workArea: ScreenRect,
  offset: number,
  padding: number
): number {
  const desiredY = cursorY + offset;
  const minY = workArea.y + padding;
  const maxY = workArea.y + workArea.height - height - padding;

  if (minY >= maxY) {
    return minY;
  }
  if (desiredY > maxY) {
    const spaceAbove = cursorY - offset - height;
    if (spaceAbove >= minY) {
      return spaceAbove;
    }
  }
  return Math.max(minY, Math.min(desiredY, maxY));
}

/**
 * Checks if a 2D point lies within given rectangular bounds.
 */
export function isPointInsideBounds(point: ScreenPoint, bounds: ScreenRect): boolean {
  return (
    point.x >= bounds.x &&
    point.x <= bounds.x + bounds.width &&
    point.y >= bounds.y &&
    point.y <= bounds.y + bounds.height
  );
}
