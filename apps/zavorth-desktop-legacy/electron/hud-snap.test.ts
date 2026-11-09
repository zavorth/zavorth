import { describe, it, expect } from 'vitest'
import {
  clampHudOrigin,
  snapHudBounds,
  windowOriginForCursorAnchor,
  HudSnapAnchorCalculator
} from './hud-snap'

const DISPLAY_WORK_AREA = { x: 0, y: 25, width: 1440, height: 875 }
const HUD_WINDOW_SIZE = { width: 620, height: 320 }

describe('HUD Window Snapping Geometry & Display Boundary Constraints', () => {
  it('positions anchor directly under cursor coordinate at standard 1.0 zoom level', () => {
    const origin = windowOriginForCursorAnchor({ x: 500, y: 400 }, { x: 310, y: 48 }, 1)
    expect(origin).toEqual({ x: 190, y: 352 })
    expect(HudSnapAnchorCalculator.calculateAnchorOrigin({ x: 500, y: 400 }, { x: 310, y: 48 }, 1)).toEqual({
      x: 190,
      y: 352
    })
  })

  it('scales anchor offset proportionally according to page zoom factor', () => {
    const scaledOrigin = windowOriginForCursorAnchor({ x: 500, y: 400 }, { x: 100, y: 50 }, 0.9)
    expect(scaledOrigin).toEqual({
      x: Math.round(500 - 100 * 0.9),
      y: Math.round(400 - 50 * 0.9)
    })
  })

  it('guarantees visible sliver on screen when cursor lands near edge of display work area', () => {
    const initialOrigin = windowOriginForCursorAnchor({ x: 10, y: 30 }, { x: 310, y: 48 }, 1)
    const constrainedOrigin = clampHudOrigin(initialOrigin, HUD_WINDOW_SIZE, DISPLAY_WORK_AREA)

    expect(constrainedOrigin.x).toBeGreaterThanOrEqual(DISPLAY_WORK_AREA.x + 40 - HUD_WINDOW_SIZE.width)
    expect(constrainedOrigin.y).toBeGreaterThanOrEqual(DISPLAY_WORK_AREA.y + 40 - HUD_WINDOW_SIZE.height)
  })

  it('composes anchor coordinate projection and boundary clamp seamlessly via snapHudBounds', () => {
    const snappedPoint = snapHudBounds({ x: 720, y: 450 }, { x: 310, y: 48 }, HUD_WINDOW_SIZE, 1, DISPLAY_WORK_AREA)
    expect(snappedPoint.x).toBe(410)
    expect(snappedPoint.y).toBe(402)
  })
})
