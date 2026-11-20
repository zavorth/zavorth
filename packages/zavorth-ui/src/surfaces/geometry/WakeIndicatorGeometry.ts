export interface WakeIndicatorGeometrySpec {
  readonly width: number;
  readonly height: number;
  readonly bottomMargin: number;
  readonly cornerRadius: number;
}

export const WAKE_INDICATOR_GEOMETRY: WakeIndicatorGeometrySpec = {
  width: 200,
  height: 44,
  bottomMargin: 32,
  cornerRadius: 22,
} as const;

export function computeWakeIndicatorPlacement(
  viewport: { width: number; height: number },
): { x: number; y: number; width: number; height: number } {
  const width = WAKE_INDICATOR_GEOMETRY.width;
  const height = WAKE_INDICATOR_GEOMETRY.height;
  const x = Math.max(0, Math.round((viewport.width - width) / 2));
  const y = Math.max(0, viewport.height - height - WAKE_INDICATOR_GEOMETRY.bottomMargin);

  return { x, y, width, height };
}
