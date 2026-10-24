/**
 * Test suite: Layout
 * Sovereign Zavorth Desktop Verification Contract
 */
import { describe, expect, it } from 'vitest'

import { hudTranscriptHeight } from './layout'

describe('hudTranscriptHeight', () => {
  it('uses the resized window space for a non-empty transcript', () => {
    expect(
      hudTranscriptHeight({
        barHeight: 58,
        contentHeight: 72,
        viewportHeight: 640
      })
    ).toBe(582)
  })

  it('keeps an empty HUD collapsed', () => {
    expect(hudTranscriptHeight({ barHeight: 58, contentHeight: 0, viewportHeight: 640 })).toBe(0)
  })
})
