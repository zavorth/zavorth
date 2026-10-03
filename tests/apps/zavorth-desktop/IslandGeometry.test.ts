import { describe, it, expect } from 'vitest';
import {
  selectIslandDisplay,
  islandWindowBounds,
  islandAcceptsCursor,
  ISLAND_PANEL_WIDTH,
  ISLAND_PANEL_HEIGHT,
  ISLAND_STRIP_WIDTH,
  ISLAND_STRIP_HEIGHT,
  ISLAND_HIT_MARGIN,
} from '../../../apps/zavorth-desktop/electron/island-geometry.js';

describe('IslandGeometry', () => {
  const primaryDisplay = {
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    internal: false,
  };

  const internalDisplay = {
    bounds: { x: 1920, y: 0, width: 2560, height: 1600 },
    internal: true,
  };

  it('selects internal display when available', () => {
    const selected = selectIslandDisplay([primaryDisplay, internalDisplay], primaryDisplay);
    expect(selected.internal).toBe(true);
    expect(selected.bounds.width).toBe(2560);
  });

  it('calculates strip bounds centered at top of display', () => {
    const bounds = islandWindowBounds(primaryDisplay, false);
    expect(bounds.width).toBe(ISLAND_STRIP_WIDTH);
    expect(bounds.height).toBe(ISLAND_STRIP_HEIGHT);
    expect(bounds.x).toBe(Math.round((1920 - ISLAND_STRIP_WIDTH) / 2));
    expect(bounds.y).toBe(0);
  });

  it('calculates panel bounds centered at top of display when expanded', () => {
    const bounds = islandWindowBounds(primaryDisplay, true);
    expect(bounds.width).toBe(ISLAND_PANEL_WIDTH);
    expect(bounds.height).toBe(ISLAND_PANEL_HEIGHT);
    expect(bounds.x).toBe(Math.round((1920 - ISLAND_PANEL_WIDTH) / 2));
    expect(bounds.y).toBe(0);
  });

  it('accepts cursor within island bounds + hit margin', () => {
    const rect = { x: 800, y: 0, w: 320, h: 60 };

    // Exactly inside
    expect(islandAcceptsCursor(rect, 850, 30)).toBe(true);

    // Inside margin (e.g. 10px to the left of x)
    expect(islandAcceptsCursor(rect, 792, 20, ISLAND_HIT_MARGIN)).toBe(true);

    // Outside margin (e.g. 20px to the left of x)
    expect(islandAcceptsCursor(rect, 775, 20, ISLAND_HIT_MARGIN)).toBe(false);

    // Below margin
    expect(islandAcceptsCursor(rect, 850, 80, ISLAND_HIT_MARGIN)).toBe(false);
  });
});
