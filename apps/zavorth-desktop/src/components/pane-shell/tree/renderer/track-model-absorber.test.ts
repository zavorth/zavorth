/**
 * Test suite: TrackModelAbsorber
 * Sovereign Zavorth Desktop Verification Contract
 */
import { describe, expect, it } from 'vitest'

import { allFixedAbsorberIndex } from './track-model'

describe('allFixedAbsorberIndex', () => {
  it('picks the last uncapped track', () => {
    const growable = [0, 1]
    const max = (i: number) => (i === 0 ? '80vh' : undefined)

    expect(allFixedAbsorberIndex(growable, max)).toBe(1)
  })

  it('bypasses a capped last track and picks an earlier uncapped one', () => {
    const growable = [0, 1]
    const max = (i: number) => (i === 1 ? '20rem' : undefined)

    expect(allFixedAbsorberIndex(growable, max)).toBe(0)
  })

  it('refuses to absorb when every fixed track is capped (review/files rail)', () => {
    const growable = [0, 1, 2]
    const max = () => '20rem'

    expect(allFixedAbsorberIndex(growable, max)).toBe(-1)
  })

  it('resolves -1 for an empty run', () => {
    expect(allFixedAbsorberIndex([], () => undefined)).toBe(-1)
  })

  it('absorbs a lone uncapped track', () => {
    expect(allFixedAbsorberIndex([3], () => undefined)).toBe(3)
  })

  it('refuses a lone capped sidebar', () => {
    expect(allFixedAbsorberIndex([0], () => '20rem')).toBe(-1)
  })
})
