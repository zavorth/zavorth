import { describe, expect, it } from 'vitest'
import {
  anchoredRect,
  clampFloatingRect,
  floatingPx,
  reflowRect,
  type FloatingViewport
} from './floating-rect'

const mockViewport: FloatingViewport = { width: 1440, height: 900, top: 34 }
const cardDimensions = { width: 240, height: 180 }

describe('FloatingGeometryEngine', () => {
  describe('anchoredRect', () => {
    it('calculates initial corner offset matching standard margin', () => {
      expect(anchoredRect('top-right', cardDimensions, mockViewport)).toMatchObject({ x: 1188, y: 46 })
      expect(anchoredRect('top-left', cardDimensions, mockViewport)).toMatchObject({ x: 12, y: 46 })
      expect(anchoredRect('bottom-right', cardDimensions, mockViewport)).toMatchObject({ x: 1188, y: 708 })
      expect(anchoredRect('bottom-left', cardDimensions, mockViewport)).toMatchObject({ x: 12, y: 708 })
    })

    it('enforces top chrome barrier for all corner configurations', () => {
      const tightViewport: FloatingViewport = { width: 320, height: 120, top: 34 }
      const cornerAnchors = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const

      for (const anchor of cornerAnchors) {
        const result = anchoredRect(anchor, cardDimensions, tightViewport)
        expect(result.y).toBeGreaterThanOrEqual(34)
      }
    })
  })

  describe('clampFloatingRect', () => {
    it('preserves grab affordance across negative and excess horizontal displacements', () => {
      expect(clampFloatingRect({ ...cardDimensions, x: 5000, y: 100 }, mockViewport).x).toBe(1392)
      expect(clampFloatingRect({ ...cardDimensions, x: -5000, y: 100 }, mockViewport).x).toBe(-192)
    })

    it('restricts vertical boundaries between reserved header and bottom limit', () => {
      expect(clampFloatingRect({ ...cardDimensions, x: 100, y: -500 }, mockViewport).y).toBe(34)
      expect(clampFloatingRect({ ...cardDimensions, x: 100, y: 5000 }, mockViewport).y).toBe(852)
    })

    it('aligns oversized surfaces cleanly without inverted offsets', () => {
      const miniatureViewport: FloatingViewport = { width: 200, height: 100, top: 34 }
      const result = clampFloatingRect(
        { x: 0, y: 0, width: 400, height: 400 },
        miniatureViewport
      )

      expect(result.x).toBeLessThanOrEqual(miniatureViewport.width)
      expect(result.y).toBe(34)
    })

    it('preserves dimensions and coords for strictly compliant positions', () => {
      const validTarget = { ...cardDimensions, x: 400, y: 200 }
      expect(clampFloatingRect(validTarget, mockViewport)).toEqual(validTarget)
    })
  })

  describe('reflowRect', () => {
    const reducedViewport: FloatingViewport = { width: 1000, height: 700, top: 34 }

    it('adjusts position smoothly alongside shifted right margin', () => {
      const initial = anchoredRect('top-right', cardDimensions, mockViewport)
      expect(reflowRect(initial, 'top-right', mockViewport, reducedViewport).x).toBe(748)
    })

    it('adjusts position smoothly alongside shifted bottom margin', () => {
      const initial = anchoredRect('bottom-left', cardDimensions, mockViewport)
      expect(reflowRect(initial, 'bottom-left', mockViewport, reducedViewport).y).toBe(508)
    })

    it('retains anchored origin for left and top alignments until clamped', () => {
      const anchorOrigin = { ...cardDimensions, x: 40, y: 60 }
      expect(reflowRect(anchorOrigin, 'top-left', mockViewport, reducedViewport)).toMatchObject({ x: 40, y: 60 })
      expect(reflowRect({ ...cardDimensions, x: 1300, y: 60 }, 'top-left', mockViewport, reducedViewport).x).toBe(952)
    })

    it('acts as an identity transformation when viewport geometry is unchanged', () => {
      const activeRect = { ...cardDimensions, x: 300, y: 300 }
      expect(reflowRect(activeRect, 'top-right', mockViewport, mockViewport)).toEqual(activeRect)
    })
  })

  describe('floatingPx', () => {
    it('parses valid numeric strings and integers while cleanly defaulting invalid values', () => {
      expect(floatingPx('216px', 240)).toBe(216)
      expect(floatingPx(300, 240)).toBe(300)
      expect(floatingPx(undefined, 240)).toBe(240)
      expect(floatingPx('auto', 240)).toBe(240)
      expect(floatingPx(Number.NaN, 240)).toBe(240)
    })
  })
})
