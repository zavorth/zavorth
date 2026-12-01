export type CompanionAnchor =
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'top-left'
  | 'free';

export interface CompanionDimensions {
  readonly width: number;
  readonly height: number;
  readonly bubbleWidth: number;
  readonly bubbleHeight: number;
  readonly mascotSize: number;
}

export const COMPANION_GEOMETRY = {
  EXPANDED_WIDTH: 280,
  EXPANDED_HEIGHT: 360,
  COMPACT_WIDTH: 80,
  COMPACT_HEIGHT: 80,
  MASCOT_DIAMETER: 64,
  CORNER_MARGIN: 24,
} as const;

export function computeCompanionPlacement(
  anchor: CompanionAnchor,
  viewport: { width: number; height: number },
  isCompact = false,
): { x: number; y: number; width: number; height: number } {
  const width = isCompact ? COMPANION_GEOMETRY.COMPACT_WIDTH : COMPANION_GEOMETRY.EXPANDED_WIDTH;
  const height = isCompact ? COMPANION_GEOMETRY.COMPACT_HEIGHT : COMPANION_GEOMETRY.EXPANDED_HEIGHT;
  const margin = COMPANION_GEOMETRY.CORNER_MARGIN;

  switch (anchor) {
    case 'bottom-right':
      return {
        x: Math.max(0, viewport.width - width - margin),
        y: Math.max(0, viewport.height - height - margin),
        width,
        height,
      };
    case 'bottom-left':
      return {
        x: margin,
        y: Math.max(0, viewport.height - height - margin),
        width,
        height,
      };
    case 'top-right':
      return {
        x: Math.max(0, viewport.width - width - margin),
        y: margin,
        width,
        height,
      };
    case 'top-left':
      return {
        x: margin,
        y: margin,
        width,
        height,
      };
    case 'free':
    default:
      return {
        x: Math.max(0, Math.round((viewport.width - width) / 2)),
        y: Math.max(0, Math.round((viewport.height - height) / 2)),
        width,
        height,
      };
  }
}
