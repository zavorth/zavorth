export interface HudTranscriptHeightInput {
  readonly contentHeight: number
  readonly barHeight: number
  readonly viewportHeight: number
}

/**
 * Calculates the exact height allocation for the HUD transcript viewport,
 * ensuring responsive scrollback space as the host container resizes.
 */
export function hudTranscriptHeight({
  barHeight,
  contentHeight,
  viewportHeight
}: HudTranscriptHeightInput): number {
  if (contentHeight < 1) {
    return 0
  }

  return Math.max(0, Math.round(viewportHeight - barHeight))
}
