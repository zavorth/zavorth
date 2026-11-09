import { describe, expect, it } from 'vitest'
import { hudTranscriptHeight } from './layout'

describe('hudTranscriptHeight geometry calculation', () => {
  it('allocates remaining window dimensions above input dock for active transcripts', () => {
    expect(
      hudTranscriptHeight({
        barHeight: 58,
        contentHeight: 72,
        viewportHeight: 640
      })
    ).toBe(582)
  })

  it('keeps transcript container collapsed to zero height when content is empty', () => {
    expect(
      hudTranscriptHeight({
        barHeight: 58,
        contentHeight: 0,
        viewportHeight: 640
      })
    ).toBe(0)
  })
})
