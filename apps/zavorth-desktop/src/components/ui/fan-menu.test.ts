import { describe, expect, it } from 'vitest'

import { fanOffsets } from './fan-menu'

const TEST_STEP_PX = 28

const computeEuclideanDistance = (first: { x: number; y: number }, second: { x: number; y: number }) =>
  Math.hypot(first.x - second.x, first.y - second.y)

describe('FanMenu Radial and Linear Offset Positioning', () => {
  it('stacks vertical layouts strictly upwards by step increments', () => {
    expect(fanOffsets('vertical', 3, TEST_STEP_PX)).toEqual([
      { x: 0, y: -TEST_STEP_PX },
      { x: 0, y: -2 * TEST_STEP_PX },
      { x: 0, y: -3 * TEST_STEP_PX }
    ])
  })

  it('balances horizontal positions symmetrically around center anchor', () => {
    expect(fanOffsets('horizontal', 2, TEST_STEP_PX)).toEqual([
      { x: -TEST_STEP_PX, y: 0 },
      { x: TEST_STEP_PX, y: 0 }
    ])
    expect(fanOffsets('horizontal', 3, TEST_STEP_PX)).toEqual([
      { x: -TEST_STEP_PX, y: 0 },
      { x: TEST_STEP_PX, y: 0 },
      { x: 2 * TEST_STEP_PX, y: 0 }
    ])
    expect(fanOffsets('horizontal', 4, TEST_STEP_PX).map(p => p.x)).toEqual([
      -2 * TEST_STEP_PX,
      -TEST_STEP_PX,
      TEST_STEP_PX,
      2 * TEST_STEP_PX
    ])
  })

  it('maintains minimum step spacing across arc radial configurations', () => {
    for (const itemCount of [1, 2, 3, 5, 8]) {
      const positions = fanOffsets('arc', itemCount, TEST_STEP_PX)
      const centerOrigin = { x: 0, y: 0 }

      expect(positions).toHaveLength(itemCount)

      for (const pt of positions) {
        expect(pt.y).toBeLessThan(0)
        expect(computeEuclideanDistance(pt, centerOrigin)).toBeGreaterThanOrEqual(TEST_STEP_PX - 1e-6)
      }

      for (let i = 1; i < itemCount; i++) {
        expect(computeEuclideanDistance(positions[i - 1], positions[i])).toBeCloseTo(TEST_STEP_PX, 6)
      }
    }
  })

  it('centers arc sectors symmetrically above the origin', () => {
    const arcPoints = fanOffsets('arc', 4, TEST_STEP_PX)

    expect(arcPoints[0].x).toBeCloseTo(-arcPoints[3].x, 6)
    expect(arcPoints[1].x).toBeCloseTo(-arcPoints[2].x, 6)
  })
})
