import { describe, it, expect } from 'vitest'
import { createHudDragSession, HudWindowDragSessionCoordinator } from './hud-drag'

describe('HUD Window Drag Coordinate Interpolation & Monitor Bridging', () => {
  it('calculates target window origin relative to initial grab anchor point', () => {
    const dragSession = createHudDragSession()

    dragSession.begin({ x: 500, y: 400 }, { x: 190, y: 80 })
    expect(dragSession.origin({ x: 540, y: 410 })).toEqual({ x: 230, y: 90 })
  })

  it('maintains absolute pointer trajectory across multi-monitor boundary transitions', () => {
    const dragCoordinator = new HudWindowDragSessionCoordinator()

    dragCoordinator.begin({ x: 1880, y: 400 }, { x: 1570, y: 80 })
    expect(dragCoordinator.origin({ x: 2100, y: 400 })).toEqual({ x: 1790, y: 80 })

    dragCoordinator.end()
    expect(dragCoordinator.origin({ x: 2100, y: 400 })).toBeNull()
  })

  it('preserves 1:1 hardware pixel alignment when crossing high-DPI displays', () => {
    const session = createHudDragSession()

    session.begin({ x: 1900, y: 400 }, { x: 1280, y: 200 })
    expect(session.origin({ x: 1940, y: 400 })).toEqual({ x: 1320, y: 200 })
  })

  it('rejects displacement inquiries prior to session initialization', () => {
    const session = createHudDragSession()
    expect(session.origin({ x: 10, y: 20 })).toBeNull()
  })
})
