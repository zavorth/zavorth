import { describe, expect, it } from 'vitest';
import {
  calculateCompanionBounds,
  isPointInsideBounds,
  COMPANION_COLLAPSED_DIMENSIONS,
  COMPANION_EXPANDED_DIMENSIONS,
} from './companion-position';

describe('companion-position', () => {
  const defaultWorkArea = { x: 0, y: 0, width: 1920, height: 1080 };

  it('centers the surface horizontally 16px below the cursor in normal conditions', () => {
    const bounds = calculateCompanionBounds({
      cursor: { x: 960, y: 500 },
      surfaceDim: COMPANION_COLLAPSED_DIMENSIONS,
      workArea: defaultWorkArea,
    });

    expect(bounds.width).toBe(680);
    expect(bounds.height).toBe(84);
    expect(bounds.x).toBe(960 - 340); // 620
    expect(bounds.y).toBe(500 + 16); // 516
  });

  it('clamps to left edge with padding when cursor is near the left border', () => {
    const bounds = calculateCompanionBounds({
      cursor: { x: 50, y: 300 },
      surfaceDim: COMPANION_COLLAPSED_DIMENSIONS,
      workArea: defaultWorkArea,
      padding: 12,
    });

    expect(bounds.x).toBe(12);
    expect(bounds.y).toBe(316);
  });

  it('clamps to right edge with padding when cursor is near the right border', () => {
    const bounds = calculateCompanionBounds({
      cursor: { x: 1900, y: 300 },
      surfaceDim: COMPANION_COLLAPSED_DIMENSIONS,
      workArea: defaultWorkArea,
      padding: 12,
    });

    const expectedMaxX = 1920 - 680 - 12; // 1228
    expect(bounds.x).toBe(expectedMaxX);
  });

  it('flips above cursor when placing below would overflow the bottom work area', () => {
    const bounds = calculateCompanionBounds({
      cursor: { x: 960, y: 1020 },
      surfaceDim: COMPANION_COLLAPSED_DIMENSIONS,
      workArea: defaultWorkArea,
      padding: 12,
      verticalOffset: 16,
    });

    // Cursor y = 1020, offset = 16, height = 84 -> desiredY = 1036, maxY = 1080 - 84 - 12 = 984.
    // Space above: 1020 - 16 - 84 = 920 >= minY (12), so flips above!
    expect(bounds.y).toBe(920);
  });

  it('clamps to maxY when neither below nor above has sufficient space', () => {
    const tinyWorkArea = { x: 0, y: 0, width: 800, height: 120 };
    const bounds = calculateCompanionBounds({
      cursor: { x: 400, y: 60 },
      surfaceDim: COMPANION_COLLAPSED_DIMENSIONS, // height 84
      workArea: tinyWorkArea,
      padding: 12,
    });

    const maxY = 120 - 84 - 12; // 24
    expect(bounds.y).toBe(maxY);
  });

  it('handles multi-monitor setups with non-zero work area origin', () => {
    const secondaryDisplayWorkArea = { x: 1920, y: -200, width: 2560, height: 1440 };
    const bounds = calculateCompanionBounds({
      cursor: { x: 2500, y: 200 },
      surfaceDim: COMPANION_EXPANDED_DIMENSIONS,
      workArea: secondaryDisplayWorkArea,
      padding: 16,
    });

    expect(bounds.x).toBe(2500 - 340); // 2160
    expect(bounds.y).toBe(200 + 16); // 216
    expect(bounds.width).toBe(680);
    expect(bounds.height).toBe(520);
  });

  it('correctly identifies whether a point is within bounds', () => {
    const bounds = { x: 100, y: 100, width: 200, height: 100 };

    expect(isPointInsideBounds({ x: 150, y: 150 }, bounds)).toBe(true);
    expect(isPointInsideBounds({ x: 100, y: 100 }, bounds)).toBe(true);
    expect(isPointInsideBounds({ x: 300, y: 200 }, bounds)).toBe(true);
    expect(isPointInsideBounds({ x: 99, y: 150 }, bounds)).toBe(false);
    expect(isPointInsideBounds({ x: 150, y: 201 }, bounds)).toBe(false);
  });
});
