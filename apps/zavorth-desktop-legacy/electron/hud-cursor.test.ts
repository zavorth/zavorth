import { describe, it, expect } from 'vitest'
import { cursorPointInWindow, HudViewportCoordinateProjector } from './hud-cursor'

const REFERENCE_VIEWPORT = { x: 300, y: 200, width: 620, height: 320 }

describe('HUD Viewport Coordinate Projection & Boundary Hit-Testing', () => {
  it('translates physical screen cursor into window-relative CSS coordinates', () => {
    expect(cursorPointInWindow({ x: 300, y: 200 }, REFERENCE_VIEWPORT, 1)).toEqual({ x: 0, y: 0 })
    expect(cursorPointInWindow({ x: 460, y: 240 }, REFERENCE_VIEWPORT, 1)).toEqual({ x: 160, y: 40 })
  })

  it('accurately divides coordinates by browser zoom factor to yield CSS pixels', () => {
    const projectedPoint = cursorPointInWindow({ x: 610, y: 380 }, REFERENCE_VIEWPORT, 0.9)
    expect(projectedPoint).toEqual({
      x: 310 / 0.9,
      y: 180 / 0.9
    })
  })

  it('yields null when pointer lies strictly exterior to the window rectangle', () => {
    const exteriorCoordinates = [
      { x: 299, y: 300 },
      { x: 500, y: 199 },
      { x: 920, y: 300 },
      { x: 500, y: 520 }
    ]

    for (const point of exteriorCoordinates) {
      expect(cursorPointInWindow(point, REFERENCE_VIEWPORT, 1)).toBeNull()
      expect(HudViewportCoordinateProjector.mapScreenCursorToCssPixels(point, REFERENCE_VIEWPORT, 1)).toBeNull()
    }
  })

  it('includes exclusive boundary limit correctly on outer margins', () => {
    expect(cursorPointInWindow({ x: 919, y: 519 }, REFERENCE_VIEWPORT, 1)).toEqual({ x: 619, y: 319 })
    expect(cursorPointInWindow({ x: 920, y: 520 }, REFERENCE_VIEWPORT, 1)).toBeNull()
  })

  it('safely defaults non-positive or non-finite zoom values to 1.0 without dividing by zero', () => {
    const testCases = [0, -1, Number.NaN, Number.POSITIVE_INFINITY]
    for (const factor of testCases) {
      expect(cursorPointInWindow({ x: 460, y: 240 }, REFERENCE_VIEWPORT, factor)).toEqual({ x: 160, y: 40 })
    }
  })
})
