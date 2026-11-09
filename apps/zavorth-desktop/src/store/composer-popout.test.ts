import { beforeEach, describe, expect, it } from 'vitest'
import {
  $composerPopout,
  clampPopoutPosition,
  POPOUT_WIDTH_REM,
  type PopoutBounds,
  setComposerPopoutPosition,
  setComposerPoppedOut
} from './composer-popout'

describe('ComposerPopoutGeometryCoordinator', () => {
  const VIEWPORT_WIDTH = 1024
  const VIEWPORT_HEIGHT = 768
  const TARGET_BOX = { height: 56, width: 320 }

  const RIGHT_QUADRANT: PopoutBounds = {
    bottom: VIEWPORT_HEIGHT,
    left: VIEWPORT_WIDTH / 2,
    right: VIEWPORT_WIDTH,
    top: 40
  }

  const LEFT_QUADRANT: PopoutBounds = {
    bottom: VIEWPORT_HEIGHT,
    left: 0,
    right: VIEWPORT_WIDTH / 2,
    top: 40
  }

  describe('clampPopoutPosition', () => {
    it('restricts entire bounding box within target viewport boundaries', () => {
      const { bottom, right } = clampPopoutPosition({ bottom: 24, right: 24 }, TARGET_BOX, RIGHT_QUADRANT)

      const boxRightEdge = VIEWPORT_WIDTH - right
      const boxLeftEdge = boxRightEdge - TARGET_BOX.width
      const boxBottomEdge = VIEWPORT_HEIGHT - bottom
      const boxTopEdge = boxBottomEdge - TARGET_BOX.height

      expect(boxLeftEdge).toBeGreaterThanOrEqual(RIGHT_QUADRANT.left)
      expect(boxRightEdge).toBeLessThanOrEqual(RIGHT_QUADRANT.right)
      expect(boxTopEdge).toBeGreaterThanOrEqual(RIGHT_QUADRANT.top)
      expect(boxBottomEdge).toBeLessThanOrEqual(RIGHT_QUADRANT.bottom)
    })

    it('corrects out-of-range coordinates into active visible quadrant', () => {
      const { right } = clampPopoutPosition({ bottom: 24, right: 900 }, TARGET_BOX, RIGHT_QUADRANT)
      expect(VIEWPORT_WIDTH - right - TARGET_BOX.width).toBeGreaterThanOrEqual(RIGHT_QUADRANT.left)
    })

    it('computes isolated clamp results deterministically per quadrant context', () => {
      const intent = { bottom: 24, right: 24 }

      const posRight = clampPopoutPosition(intent, TARGET_BOX, RIGHT_QUADRANT)
      const posLeft = clampPopoutPosition(intent, TARGET_BOX, LEFT_QUADRANT)

      expect(posRight).not.toEqual(posLeft)
      expect(clampPopoutPosition(intent, TARGET_BOX, RIGHT_QUADRANT)).toEqual(posRight)
    })

    it('defaults to full viewport boundaries when no specific boundary area is passed', () => {
      const { bottom, right } = clampPopoutPosition({ bottom: 24, right: 24 }, TARGET_BOX, undefined)
      expect(bottom).toBe(24)
      expect(right).toBe(24)
    })

    it('falls back to standard rem-calculated width when dimensions are unmeasured', () => {
      const { right } = clampPopoutPosition({ bottom: 24, right: 5000 }, undefined, RIGHT_QUADRANT)
      expect(VIEWPORT_WIDTH - right - POPOUT_WIDTH_REM * 16).toBeGreaterThanOrEqual(RIGHT_QUADRANT.left)
    })
  })

  describe('Popout Window State Cycle', () => {
    beforeEach(() => {
      $composerPopout.set({ poppedOut: false, position: { bottom: 24, right: 24 } })
    })

    it('preserves user position coordinates across toggle transitions', () => {
      setComposerPopoutPosition({ bottom: 200, right: 200 })
      setComposerPoppedOut(true)

      const floatingState = $composerPopout.get()
      setComposerPoppedOut(false)

      expect($composerPopout.get().position).toEqual(floatingState.position)
      setComposerPoppedOut(true)
      expect($composerPopout.get()).toEqual(floatingState)
    })
  })
})
