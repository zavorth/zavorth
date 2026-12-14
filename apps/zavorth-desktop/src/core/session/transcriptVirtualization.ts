/**
 * Scroll virtualization for the transcript column.
 *
 * The transcript keeps a hard window of mounted turns (see
 * `computeTranscriptWindow`) and this module decides, inside that window,
 * which turns actually mount for the current scroll position. Heights are
 * measured after mount and cached by the host component; turns never
 * measured use the running average (or the default estimate), so the total
 * height — and therefore every scrollTop-based behavior (follow-tail,
 * load-older anchoring, jump-to-turn) — stays honest while only a slice of
 * turns is in the DOM.
 */

export const DEFAULT_ESTIMATED_TURN_HEIGHT_PX = 160;
export const VIRTUAL_OVERSCAN_PX = 1200;
/** Fallback viewport used when layout is unavailable (jsdom, first paint). */
export const FALLBACK_VIEWPORT_HEIGHT_PX = 800;

/** Cumulative offsets: `offsets[i]` is the top edge of turn `i`, last entry is total height. */
export function buildTurnOffsets(
  heights: readonly (number | undefined)[],
  fallbackHeightPx: number = DEFAULT_ESTIMATED_TURN_HEIGHT_PX,
): number[] {
  const measured = heights.filter((h): h is number => typeof h === 'number' && h > 0);
  const average = measured.length > 0
    ? measured.reduce((sum, h) => sum + h, 0) / measured.length
    : fallbackHeightPx;
  const offsets = new Array<number>(heights.length + 1);
  offsets[0] = 0;
  for (let i = 0; i < heights.length; i += 1) {
    const height = heights[i];
    offsets[i + 1] = offsets[i]! + (typeof height === 'number' && height > 0 ? height : average);
  }
  return offsets;
}

export interface VirtualWindowRequest {
  readonly offsets: readonly number[];
  readonly scrollTop: number;
  readonly viewportHeightPx: number;
  readonly overscanPx?: number;
  /** Anchor at the tail (auto-follow): render the end of the transcript. */
  readonly followBottom?: boolean;
  /** Turn index that must be mounted (jump-to-turn / search), with context. */
  readonly forcedIndex?: number | null;
  readonly forcedContextTurns?: number;
}

export interface VirtualWindow {
  readonly startIndex: number;
  /** Exclusive. */
  readonly endIndex: number;
  readonly topSpacerPx: number;
  readonly bottomSpacerPx: number;
  readonly totalHeightPx: number;
}

function firstIndexEndingAfter(offsets: readonly number[], threshold: number): number {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (offsets[mid + 1]! > threshold) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

function firstIndexStartingAtOrAfter(offsets: readonly number[], threshold: number): number {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (offsets[mid]! >= threshold) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/**
 * Computes the mounted slice for the current scroll position. Pure and
 * deterministic: same offsets + viewport in, same window out.
 */
export function computeVirtualWindow(request: VirtualWindowRequest): VirtualWindow {
  const { offsets } = request;
  const count = offsets.length - 1;
  const totalHeightPx = count > 0 ? offsets[count]! : 0;
  if (count <= 0) {
    return { startIndex: 0, endIndex: 0, topSpacerPx: 0, bottomSpacerPx: 0, totalHeightPx: 0 };
  }

  const overscan = Math.max(0, request.overscanPx ?? VIRTUAL_OVERSCAN_PX);
  const viewport = request.viewportHeightPx > 0 ? request.viewportHeightPx : FALLBACK_VIEWPORT_HEIGHT_PX;
  const scrollTop = Math.max(0, request.scrollTop);

  let windowTop: number;
  let windowBottom: number;
  if (request.followBottom) {
    windowBottom = totalHeightPx;
    windowTop = Math.max(0, totalHeightPx - viewport - overscan);
  } else {
    windowTop = Math.max(0, scrollTop - overscan);
    windowBottom = Math.min(totalHeightPx, scrollTop + viewport + overscan);
  }

  let startIndex = firstIndexEndingAfter(offsets, windowTop);
  let endIndex = firstIndexStartingAtOrAfter(offsets, windowBottom);
  if (endIndex <= startIndex) {
    endIndex = Math.min(count, startIndex + 1);
  }

  const forced = request.forcedIndex;
  if (forced !== null && forced !== undefined && forced >= 0 && forced < count) {
    const context = Math.max(0, request.forcedContextTurns ?? 10);
    startIndex = Math.min(startIndex, Math.max(0, forced - context));
    endIndex = Math.max(endIndex, Math.min(count, forced + 1 + context));
  }

  startIndex = Math.max(0, Math.min(startIndex, count));
  endIndex = Math.max(startIndex, Math.min(endIndex, count));
  return {
    startIndex,
    endIndex,
    topSpacerPx: offsets[startIndex]!,
    bottomSpacerPx: totalHeightPx - offsets[endIndex]!,
    totalHeightPx,
  };
}
