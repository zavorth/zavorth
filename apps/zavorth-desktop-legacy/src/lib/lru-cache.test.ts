import { describe, expect, it } from 'vitest'
import { LruCache } from './lru-cache'

describe('LruCache Domain Utility', () => {
  it('strictly bounds storage to the configured capacity limit', () => {
    const cache = new LruCache<number, string>(3)

    for (let index = 0; index < 100; index++) {
      cache.set(index, `item-${index}`)
    }

    expect(cache.size).toBe(3)
    expect(Array.from(cache.keys())).toEqual([97, 98, 99])
  })

  it('evicts the least recently accessed item upon capacity saturation', () => {
    const cache = new LruCache<string, number>(2)

    cache.set('alpha', 1)
    cache.set('beta', 2)
    const accessed = cache.get('alpha')
    expect(accessed).toBe(1)

    cache.set('gamma', 3)

    expect(cache.get('alpha')).toBe(1)
    expect(cache.get('beta')).toBeUndefined()
    expect(cache.get('gamma')).toBe(3)
  })

  it('updates entry value in place without evicting adjacent keys', () => {
    const cache = new LruCache<string, number>(2)

    cache.set('first', 10)
    cache.set('second', 20)
    cache.set('first', 99)

    expect(cache.size).toBe(2)
    expect(cache.get('first')).toBe(99)
    expect(cache.get('second')).toBe(20)
  })

  it('checks membership through has without altering access order', () => {
    const cache = new LruCache<string, number>(2)

    cache.set('key1', 100)
    cache.set('key2', 200)

    expect(cache.has('key1')).toBe(true)

    // Inserting key3 should evict key1 since has() did not promote it
    cache.set('key3', 300)

    expect(cache.has('key1')).toBe(false)
    expect(cache.has('key2')).toBe(true)
    expect(cache.get('key3')).toBe(300)
  })

  it('properly removes keys and releases capacity upon deletion', () => {
    const cache = new LruCache<string, number>(2)

    cache.set('target', 42)
    expect(cache.delete('target')).toBe(true)
    expect(cache.delete('target')).toBe(false)
    expect(cache.size).toBe(0)

    cache.set('x', 1)
    cache.set('y', 2)

    expect(Array.from(cache.keys())).toEqual(['x', 'y'])
  })
})
