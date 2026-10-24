/**
 * Test suite: LayoutPinnedOrder
 * Sovereign Zavorth Desktop Verification Contract
 */
import { beforeEach, describe, expect, it } from 'vitest'

import { $pinnedSessionIds, setPinnedSessionOrder } from './layout'

beforeEach(() => {
  $pinnedSessionIds.set([])
})

describe('setPinnedSessionOrder', () => {
  it('applies a full reorder', () => {
    $pinnedSessionIds.set(['a', 'b', 'c'])
    setPinnedSessionOrder(['c', 'b', 'a'])

    expect($pinnedSessionIds.get()).toEqual(['c', 'b', 'a'])
  })

  it('reorders a subset in place, leaving unresolved pins alone', () => {
    $pinnedSessionIds.set(['loaded1', 'unresolved', 'loaded2'])
    setPinnedSessionOrder(['loaded2', 'loaded1'])

    expect($pinnedSessionIds.get()).toEqual(['loaded2', 'unresolved', 'loaded1'])
  })

  it('disregards ids that are not pinned', () => {
    $pinnedSessionIds.set(['a', 'b'])
    setPinnedSessionOrder(['b', 'stranger', 'a'])

    expect($pinnedSessionIds.get()).toEqual(['b', 'a'])
  })

  it('maintains unchanged state when the drag names nothing pinned', () => {
    const before = ['a', 'b']
    $pinnedSessionIds.set(before)
    setPinnedSessionOrder(['ghost'])

    expect($pinnedSessionIds.get()).toBe(before)
  })

  it('keeps the same array reference when the order is unchanged', () => {
    const before = ['a', 'b']
    $pinnedSessionIds.set(before)
    setPinnedSessionOrder(['a', 'b'])

    expect($pinnedSessionIds.get()).toBe(before)
  })
})
