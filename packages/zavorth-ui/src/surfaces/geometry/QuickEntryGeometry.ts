export interface QuickEntryGeometrySpec {
  readonly width: number;
  readonly minHeight: number;
  readonly defaultHeight: number;
  readonly maxHeight: number;
  readonly topOffsetRatio: number;
}

export const QUICK_ENTRY_GEOMETRY: QuickEntryGeometrySpec = {
  width: 640,
  minHeight: 120,
  defaultHeight: 180,
  maxHeight: 460,
  topOffsetRatio: 0.22,
} as const;

export function computeQuickEntryPlacement(
  viewport: { width: number; height: number },
  measuredHeight = QUICK_ENTRY_GEOMETRY.defaultHeight,
): { x: number; y: number; width: number; height: number } {
  const width = Math.min(QUICK_ENTRY_GEOMETRY.width, Math.max(320, viewport.width - 40));
  const height = Math.min(
    QUICK_ENTRY_GEOMETRY.maxHeight,
    Math.max(QUICK_ENTRY_GEOMETRY.minHeight, measuredHeight),
  );
  const x = Math.max(0, Math.round((viewport.width - width) / 2));
  const y = Math.max(20, Math.round(viewport.height * QUICK_ENTRY_GEOMETRY.topOffsetRatio));

  return { x, y, width, height };
}
