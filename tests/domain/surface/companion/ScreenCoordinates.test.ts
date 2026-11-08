import { describe, it, expect } from '@jest/globals';
import { ScreenCoordinates } from '../../../../src/domain/surface/companion/domain/value-objects/ScreenCoordinates.js';

describe('ScreenCoordinates Value Object', () => {
  it('should create valid coordinates and freeze instance', () => {
    const coords = ScreenCoordinates.create(100.4, 200.6);
    expect(coords.x).toBe(100);
    expect(coords.y).toBe(201);
    expect(Object.isFrozen(coords)).toBe(true);
  });

  it('should throw error when given non-finite values', () => {
    expect(() => new ScreenCoordinates(NaN, 100)).toThrow('finite numbers');
    expect(() => new ScreenCoordinates(100, Infinity)).toThrow('finite numbers');
  });

  it('should verify equality correctly', () => {
    const a = new ScreenCoordinates(300, 400);
    const b = new ScreenCoordinates(300, 400);
    const c = new ScreenCoordinates(300, 401);

    expect(a.equals(b)).toBe(true);
    expect(a.equals(c)).toBe(false);
  });

  it('should calculate offset immutably', () => {
    const original = new ScreenCoordinates(50, 50);
    const moved = original.offset(25, -10);

    expect(moved.x).toBe(75);
    expect(moved.y).toBe(40);
    expect(original.x).toBe(50);
  });

  it('should clamp within container bounds to prevent screen clipping', () => {
    const surfaceSize = { width: 460, height: 200 };
    const displayBounds = { x: 0, y: 0, width: 1920, height: 1080 };

    // Point near bottom-right edge
    const nearEdge = new ScreenCoordinates(1800, 950);
    const clamped = nearEdge.clampWithinBounds(surfaceSize, displayBounds);

    expect(clamped.x).toBe(1920 - 460); // 1460
    expect(clamped.y).toBe(1080 - 200); // 880

    // Point near negative bounds
    const negative = new ScreenCoordinates(-50, -20);
    const clampedNeg = negative.clampWithinBounds(surfaceSize, displayBounds);

    expect(clampedNeg.x).toBe(0);
    expect(clampedNeg.y).toBe(0);
  });
});
