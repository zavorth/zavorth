/**
 * Test suite: ComposerPopout
 * Sovereign Zavorth Desktop Verification Contract
 */
import { beforeEach, describe, expect, it } from 'vitest'

import {
  $composerPopout,
  clampPopoutPosition,
  POPOUT_WIDTH_REM,
  type PopoutBounds,
  setComposerPopoutPosition,
  setComposerPoppedOut
} from './composer-popout'

const VW = 1024
const VH = 768

const BOX = { height: 56, width: 320 }

const RIGHT_HALF: PopoutBounds = { bottom: VH, left: VW / 2, right: VW, top: 40 }
const LEFT_HALF: PopoutBounds = { bottom: VH, left: 0, right: VW / 2, top: 40 }

describe('clampPopoutPosition', () => {
  it('keeps the whole box inside its surface, not just its corner', () => {
    const { bottom, right } = clampPopoutPosition({ bottom: 24, right: 24 }, BOX, RIGHT_HALF)

    const boxRight = VW - right
    const boxLeft = boxRight - BOX.width
    const boxBottom = VH - bottom
    const boxTop = boxBottom - BOX.height

    expect(boxLeft).toBeGreaterThanOrEqual(RIGHT_HALF.left)
    expect(boxRight).toBeLessThanOrEqual(RIGHT_HALF.right)
    expect(boxTop).toBeGreaterThanOrEqual(RIGHT_HALF.top)
    expect(boxBottom).toBeLessThanOrEqual(RIGHT_HALF.bottom)
  })

  it('pulls an out-of-bounds intent back into the surface', () => {
    const { right } = clampPopoutPosition({ bottom: 24, right: 900 }, BOX, RIGHT_HALF)

    expect(VW - right - BOX.width).toBeGreaterThanOrEqual(RIGHT_HALF.left)
  })

  it('is pure — the same intent yields a different placement per surface', () => {
    const intent = { bottom: 24, right: 24 }

    const onRight = clampPopoutPosition(intent, BOX, RIGHT_HALF)
    const onLeft = clampPopoutPosition(intent, BOX, LEFT_HALF)

    expect(onRight).not.toEqual(onLeft)
    expect(clampPopoutPosition(intent, BOX, RIGHT_HALF)).toEqual(onRight)
  })

  it('defaults to the full window when the surface has no measured area', () => {
    const { bottom, right } = clampPopoutPosition({ bottom: 24, right: 24 }, BOX, undefined)

    expect(bottom).toBe(24)
    expect(right).toBe(24)
  })

  it('assumes the compact float width when the box is unmeasured', () => {
    const { right } = clampPopoutPosition({ bottom: 24, right: 5000 }, undefined, RIGHT_HALF)

    expect(VW - right - POPOUT_WIDTH_REM * 16).toBeGreaterThanOrEqual(RIGHT_HALF.left)
  })
})

describe('window-wide pop-out placement', () => {
  beforeEach(() => {
    $composerPopout.set({ poppedOut: false, position: { bottom: 24, right: 24 } })
  })

  it('keeps the resting placement through docking and reopening', () => {
    setComposerPopoutPosition({ bottom: 200, right: 200 })
    setComposerPoppedOut(true)
    const floating = $composerPopout.get()
    setComposerPoppedOut(false)
    expect($composerPopout.get().position).toEqual(floating.position)
    setComposerPoppedOut(true)
    expect($composerPopout.get()).toEqual(floating)
  })
})
