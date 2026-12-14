import { describe, expect, it } from 'vitest';
import {
  buildTurnOffsets,
  computeVirtualWindow,
} from '../src/core/session/transcriptVirtualization';

const uniform = (count: number, height: number) =>
  buildTurnOffsets(new Array<number>(count).fill(height));

describe('buildTurnOffsets', () => {
  it('builds cumulative offsets and uses the measured average for unknown turns', () => {
    const offsets = buildTurnOffsets([100, undefined, 300]);
    // Unknown turn falls back to the average of measured heights (200).
    expect(offsets).toEqual([0, 100, 300, 600]);
  });

  it('uses the default estimate when nothing has been measured yet', () => {
    const offsets = buildTurnOffsets([undefined, undefined]);
    expect(offsets).toEqual([0, 160, 320]);
  });

  it('handles the empty transcript', () => {
    expect(buildTurnOffsets([])).toEqual([0]);
  });
});

describe('computeVirtualWindow', () => {
  it('renders the whole transcript when everything fits in the overscan', () => {
    const offsets = uniform(5, 100);
    const window = computeVirtualWindow({ offsets, scrollTop: 0, viewportHeightPx: 600 });
    expect(window.startIndex).toBe(0);
    expect(window.endIndex).toBe(5);
    expect(window.topSpacerPx).toBe(0);
    expect(window.bottomSpacerPx).toBe(0);
    expect(window.totalHeightPx).toBe(500);
  });

  it('windows around the scroll position with spacers preserving total height', () => {
    const offsets = uniform(100, 100); // 10_000px total
    const window = computeVirtualWindow({
      offsets,
      scrollTop: 5000,
      viewportHeightPx: 1000,
      overscanPx: 500,
    });
    expect(window.topSpacerPx).toBe(4500);
    expect(window.bottomSpacerPx).toBe(3500);
    expect(window.topSpacerPx + (window.endIndex - window.startIndex) * 100 + window.bottomSpacerPx).toBe(10_000);
    expect(window.startIndex).toBeLessThan(50);
    expect(window.endIndex).toBeGreaterThan(50);
  });

  it('anchors at the tail when following the bottom', () => {
    const offsets = uniform(100, 100);
    const window = computeVirtualWindow({
      offsets,
      scrollTop: 0,
      viewportHeightPx: 1000,
      overscanPx: 500,
      followBottom: true,
    });
    expect(window.endIndex).toBe(100);
    expect(window.bottomSpacerPx).toBe(0);
    expect(window.startIndex).toBe(85);
  });

  it('expands around a forced turn (jump-to-turn) with context', () => {
    const offsets = uniform(100, 100);
    const window = computeVirtualWindow({
      offsets,
      scrollTop: 9000,
      viewportHeightPx: 1000,
      overscanPx: 0,
      forcedIndex: 10,
      forcedContextTurns: 3,
    });
    expect(window.startIndex).toBeLessThanOrEqual(7);
    expect(window.endIndex).toBeGreaterThanOrEqual(14);
  });

  it('handles empty and single-turn transcripts', () => {
    expect(computeVirtualWindow({ offsets: [0], scrollTop: 0, viewportHeightPx: 800 })).toEqual({
      startIndex: 0,
      endIndex: 0,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
      totalHeightPx: 0,
    });
    const single = computeVirtualWindow({ offsets: uniform(1, 200), scrollTop: 0, viewportHeightPx: 800 });
    expect(single.endIndex).toBe(1);
  });

  it('is deterministic for equal inputs', () => {
    const offsets = uniform(50, 120);
    const request = { offsets, scrollTop: 2000, viewportHeightPx: 900, overscanPx: 600 };
    expect(computeVirtualWindow(request)).toEqual(computeVirtualWindow(request));
  });
});
