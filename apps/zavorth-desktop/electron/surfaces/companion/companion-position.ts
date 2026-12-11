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
  width: 380,
  height: 132,
});

export const COMPANION_EXPANDED_DIMENSIONS: ScreenDimension = Object.freeze({
  width: 680,
  height: 520,
});

const DEFAULT_PADDING = 12;
const DEFAULT_VERTICAL_OFFSET = 16;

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

export interface CalculateResizedBoundsOptions {
  readonly bounds: ScreenRect;
  readonly surfaceDim: ScreenDimension;
  readonly workArea: ScreenRect;
  readonly padding?: number;
}

/**
 * Resizes around the window's current top-left.
 *
 * A resize is not a new summon: re-deriving the position from a cursor would
 * move the card every time its content grows, and each move would feed the
 * next resize. This keeps the anchor stable and only clamps the result so a
 * larger card cannot leave the work area.
 */
export function calculateResizedCompanionBounds(
  options: CalculateResizedBoundsOptions,
): ScreenRect {
  const padding = options.padding ?? DEFAULT_PADDING;
  const width = Math.min(
    options.surfaceDim.width,
    Math.max(1, options.workArea.width - 2 * padding),
  );
  const height = Math.min(
    options.surfaceDim.height,
    Math.max(1, options.workArea.height - 2 * padding),
  );

  const minX = options.workArea.x + padding;
  const maxX = options.workArea.x + options.workArea.width - width - padding;
  const minY = options.workArea.y + padding;
  const maxY = options.workArea.y + options.workArea.height - height - padding;

  const x = minX >= maxX ? minX : Math.max(minX, Math.min(options.bounds.x, maxX));
  const y = minY >= maxY ? minY : Math.max(minY, Math.min(options.bounds.y, maxY));

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  };
}

function resolveHorizontalCoordinate(
  cursorX: number,
  width: number,
  workArea: ScreenRect,
  padding: number,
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
  padding: number,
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

export function isPointInsideBounds(point: ScreenPoint, bounds: ScreenRect): boolean {
  return (
    point.x >= bounds.x &&
    point.x <= bounds.x + bounds.width &&
    point.y >= bounds.y &&
    point.y <= bounds.y + bounds.height
  );
}
