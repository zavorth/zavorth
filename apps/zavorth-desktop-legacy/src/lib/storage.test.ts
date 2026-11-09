import { beforeEach, describe, expect, it } from 'vitest'
import { persistStringArray, storedStringArray } from './storage'

describe('storedStringArray LocalStorage Adapter', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('evicts local storage key when empty array is supplied', () => {
    window.localStorage.setItem('test.order', JSON.stringify(['item-1']))

    persistStringArray('test.order', [])

    expect(window.localStorage.getItem('test.order')).toBeNull()
    expect(storedStringArray('test.order')).toEqual([])
  })

  it('serializes and recovers non-empty string collections accurately', () => {
    persistStringArray('test.order', ['item-alpha', 'item-beta'])

    expect(window.localStorage.getItem('test.order')).toBe(JSON.stringify(['item-alpha', 'item-beta']))
    expect(storedStringArray('test.order')).toEqual(['item-alpha', 'item-beta'])
  })
})
