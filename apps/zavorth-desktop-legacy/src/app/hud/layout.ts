export interface HudTranscriptHeightInput {
  contentHeight: number
  barHeight: number
  viewportHeight: number
}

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
