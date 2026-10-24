/**
 * Test suite: RoamGeometry
 * Sovereign Zavorth Desktop Verification Contract
 */
import { describe, expect, it } from 'vitest'

import { GROUND_EPS, groundTop, type Ledge, overlapsX, resolveLedge } from './roam-geometry'

const ledge = (y: number, left = 0, right = 1000): Ledge => ({ left, right, y })

describe('groundTop', () => {
  it('sinks the feet by the padding offset so they meet the surface', () => {
    expect(groundTop(ledge(500), 100)).toBe(404)
  })
})

describe('overlapsX', () => {
  it('is true only when the walkable ranges share real width', () => {
    expect(overlapsX(ledge(0, 0, 100), ledge(0, 50, 200))).toBe(true)
    expect(overlapsX(ledge(0, 0, 100), ledge(0, 100, 200))).toBe(false) // touching, not overlapping
    expect(overlapsX(ledge(0, 0, 100), ledge(0, 300, 400))).toBe(false)
  })
})

describe('resolveLedge', () => {
  const floor = ledge(600)
  const shelf = ledge(300, 100, 400)

  it('resolves the highest surface at or below the feet under the current x', () => {
    const petH = 100
    const onShelf = resolveLedge([floor, shelf], 200, shelf.y - petH, petH)
    expect(onShelf).toBe(shelf)
  })

  it('disregards surfaces the pet is not horizontally over', () => {
    const petH = 100
    const onFloor = resolveLedge([floor, shelf], 800, floor.y - petH, petH)
    expect(onFloor).toBe(floor)
  })

  it('defaults to the floor (ledges[0]) when below everything', () => {
    const petH = 100
    const below = resolveLedge([floor, shelf], 200, 5000, petH)
    expect(below).toBe(floor)
  })

  it('counts a surface within GROUND_EPS of the feet as standing on it', () => {
    const petH = 100
    const justAbove = resolveLedge([floor], 10, floor.y - petH - GROUND_EPS + 0.5, petH)
    expect(justAbove).toBe(floor)
  })
})
