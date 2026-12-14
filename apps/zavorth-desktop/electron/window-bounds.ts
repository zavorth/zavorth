import fs from 'node:fs';
import path from 'node:path';

export interface WindowWorkArea {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PersistedWindowBounds {
  readonly x?: number;
  readonly y?: number;
  readonly width: number;
  readonly height: number;
  readonly isMaximized: boolean;
}

export const DEFAULT_WINDOW_BOUNDS: PersistedWindowBounds = {
  width: 1380,
  height: 890,
  isMaximized: false,
};

export interface WindowBoundsLimits {
  readonly minWidth: number;
  readonly minHeight: number;
}

export const DEFAULT_WINDOW_LIMITS: WindowBoundsLimits = {
  minWidth: 960,
  minHeight: 640,
};

/** Validates and clamps persisted window bounds against active displays. */
export function sanitizeWindowBounds(
  raw: unknown,
  displays: readonly { readonly workArea: WindowWorkArea }[],
  defaults: PersistedWindowBounds = DEFAULT_WINDOW_BOUNDS,
  limits: WindowBoundsLimits = DEFAULT_WINDOW_LIMITS,
): PersistedWindowBounds {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawWidth = typeof rec.width === 'number' && Number.isFinite(rec.width) ? Math.round(rec.width) : defaults.width;
  const rawHeight = typeof rec.height === 'number' && Number.isFinite(rec.height) ? Math.round(rec.height) : defaults.height;
  const width = Math.max(limits.minWidth, rawWidth);
  const height = Math.max(limits.minHeight, rawHeight);
  const isMaximized = Boolean(rec.isMaximized);

  const rawX = typeof rec.x === 'number' && Number.isFinite(rec.x) ? Math.round(rec.x) : undefined;
  const rawY = typeof rec.y === 'number' && Number.isFinite(rec.y) ? Math.round(rec.y) : undefined;

  if (rawX === undefined || rawY === undefined) {
    return { width, height, isMaximized };
  }

  if (displays.length === 0) {
    return { x: rawX, y: rawY, width, height, isMaximized };
  }

  const visibleOnAnyDisplay = displays.some(({ workArea }) => {
    const right = rawX + width;
    const bottom = rawY + height;
    const areaRight = workArea.x + workArea.width;
    const areaBottom = workArea.y + workArea.height;
    return right > workArea.x + 80 && rawX < areaRight - 80 && bottom > workArea.y + 40 && rawY < areaBottom - 40;
  });

  if (!visibleOnAnyDisplay) {
    const primary = displays[0]!.workArea;
    return {
      x: primary.x + Math.max(0, Math.round((primary.width - width) / 2)),
      y: primary.y + Math.max(0, Math.round((primary.height - height) / 2)),
      width: Math.min(width, primary.width),
      height: Math.min(height, primary.height),
      isMaximized,
    };
  }

  return { x: rawX, y: rawY, width, height, isMaximized };
}

/** Reads persisted window bounds from disk, returning safe defaults when absent or invalid. */
export function readWindowBounds(
  filePath: string,
  displays: readonly { readonly workArea: WindowWorkArea }[],
  defaults: PersistedWindowBounds = DEFAULT_WINDOW_BOUNDS,
  limits: WindowBoundsLimits = DEFAULT_WINDOW_LIMITS,
): PersistedWindowBounds {
  try {
    if (!fs.existsSync(filePath)) {
      return defaults;
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    return sanitizeWindowBounds(raw, displays, defaults, limits);
  } catch {
    return defaults;
  }
}

/** Persists window bounds atomically to disk. */
export function writeWindowBounds(filePath: string, bounds: PersistedWindowBounds): void {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(bounds, null, 2), 'utf8');
  } catch (error: unknown) {
    console.warn('[window-bounds] Failed to write window bounds:', error);
  }
}
