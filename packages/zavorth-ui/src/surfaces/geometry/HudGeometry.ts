export interface HudTranscriptHeightInput {
  /** Measured message rows, including the HUD sheet overhang. */
  readonly contentHeight: number;
  /** The composer's measured height. */
  readonly barHeight: number;
  /** The HUD window's current inner height. */
  readonly viewportHeight: number;
}

export interface HudGeometrySpec {
  readonly width: number;
  readonly minHeight: number;
  readonly defaultHeight: number;
  readonly maxHeight: number;
  readonly snapOffsetRight: number;
  readonly snapOffsetTop: number;
}

export const HUD_GEOMETRY: HudGeometrySpec = {
  width: 440,
  minHeight: 180,
  defaultHeight: 520,
  maxHeight: 900,
  snapOffsetRight: 24,
  snapOffsetTop: 48,
} as const;

/**
 * The HUD transcript owns all available space after the composer once there is
 * something to show. A resizable HUD must expose more scrollback as it grows;
 * sizing the band to its message rows instead leaves a larger empty native
 * window around the same fixed-height transcript.
 */
export function hudTranscriptHeight({
  barHeight,
  contentHeight,
  viewportHeight,
}: HudTranscriptHeightInput): number {
  if (contentHeight < 1) {
    return 0;
  }

  return Math.max(0, Math.round(viewportHeight - barHeight));
}
