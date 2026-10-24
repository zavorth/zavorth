/**
 * Test suite: Rotation
 * Sovereign Zavorth Desktop Verification Contract
 */
import { describe, expect, it } from 'vitest'

import { nextTip } from './rotation'

const ORDER = ['a', 'b', 'c'] as const

describe('nextTip', () => {
  it('steps over tips that have already been shown, retired or not', () => {
    expect(nextTip(ORDER, ORDER, { lastShownId: 'a', retired: [], seen: ['a', 'b'] })).toBe('c')
    expect(nextTip(ORDER, ORDER, { lastShownId: 'c', retired: [], seen: ['b', 'c'] })).toBe('a')
  })

  it('runs dry once every tip has been shown once', () => {
    expect(nextTip(ORDER, ORDER, { lastShownId: 'c', retired: [], seen: [...ORDER] })).toBeNull()
  })
})
