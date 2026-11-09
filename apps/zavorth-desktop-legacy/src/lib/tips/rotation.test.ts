import { describe, expect, it } from 'vitest'

import { nextTip } from './rotation'

const CATALOG_ORDER = ['a', 'b', 'c'] as const

describe('Tip Rotation Engine', () => {
  it('advances sequentially past previously seen tips', () => {
    expect(nextTip(CATALOG_ORDER, CATALOG_ORDER, { lastShownId: 'a', retired: [], seen: ['a', 'b'] })).toBe('c')
    expect(nextTip(CATALOG_ORDER, CATALOG_ORDER, { lastShownId: 'c', retired: [], seen: ['b', 'c'] })).toBe('a')
  })

  it('exhausts rotation after all catalog entries have been presented', () => {
    expect(nextTip(CATALOG_ORDER, CATALOG_ORDER, { lastShownId: 'c', retired: [], seen: [...CATALOG_ORDER] })).toBeNull()
  })
})
