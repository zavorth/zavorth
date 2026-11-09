import { describe, expect, it } from 'vitest'
import {
  HIGHLIGHT_CACHE_MAX_CHARS,
  HIGHLIGHT_CACHE_MAX_ENTRIES,
  HighlightCache,
  highlightCacheKey
} from '@/components/chat/shiki-highlight-cache'

describe('highlightCacheKey utility', () => {
  it('differentiates distinct scopes, syntax languages and code payloads', () => {
    const keyA = highlightCacheKey('scope-1', 'ts', 'const x = 1')
    const keyB = highlightCacheKey('scope-1', 'ts', 'const x = 2')

    expect(keyA).not.toBe(keyB)
    expect(highlightCacheKey('scope-1', 'js', 'const x = 1')).not.toBe(keyA)
    expect(highlightCacheKey('scope-2', 'ts', 'const x = 1')).not.toBe(keyA)
  })
})

describe('HighlightCache LRU engine', () => {
  it('maintains entry recency upon retrieval and evicts least recently accessed entries', () => {
    const cache = new HighlightCache(3, 1000)

    cache.set('a', 'A')
    cache.set('b', 'B')
    cache.set('c', 'C')

    expect(cache.get('a')).toBe('A')
    cache.set('d', 'D')

    expect(cache.has('b')).toBe(false)
    expect(cache.get('a')).toBe('A')
    expect(cache.get('c')).toBe('C')
    expect(cache.get('d')).toBe('D')
  })

  it('enforces maximum entry count boundaries via LRU eviction', () => {
    const cache = new HighlightCache(2, 1_000_000)

    cache.set('a', 'A')
    cache.set('b', 'B')
    cache.set('c', 'C')

    expect(cache.size).toBe(2)
    expect(cache.has('a')).toBe(false)
    expect(cache.has('b')).toBe(true)
    expect(cache.has('c')).toBe(true)
  })

  it('evicts oldest entries when cumulative character limit is reached', () => {
    const cache = new HighlightCache(HIGHLIGHT_CACHE_MAX_ENTRIES, 10)

    cache.set('a', '12345')
    cache.set('b', '123456')

    expect(cache.size).toBe(1)
    expect(cache.has('a')).toBe(false)
    expect(cache.has('b')).toBe(true)
    expect(cache.totalChars).toBeLessThanOrEqual(10)
  })

  it('updates existing entry lengths cleanly without duplicate character tracking', () => {
    const cache = new HighlightCache(2, 100)

    cache.set('a', '12345')
    cache.set('a', '1234567890')

    expect(cache.size).toBe(1)
    expect(cache.totalChars).toBe(10)
  })

  it('safely bounds memory consumption across intense bursts of unique highlighting items', () => {
    const cache = new HighlightCache(HIGHLIGHT_CACHE_MAX_ENTRIES, HIGHLIGHT_CACHE_MAX_CHARS)

    for (let idx = 0; idx < 2_000; idx++) {
      cache.set(`block-${idx}`, `html-${idx}`.repeat(100))
    }

    expect(cache.size).toBeLessThanOrEqual(HIGHLIGHT_CACHE_MAX_ENTRIES)
    expect(cache.totalChars).toBeLessThanOrEqual(HIGHLIGHT_CACHE_MAX_CHARS)
  })

  it('purges all cache entries and character tallies upon clear invocation', () => {
    const cache = new HighlightCache()

    cache.set('a', 'A')
    cache.clear()

    expect(cache.size).toBe(0)
    expect(cache.totalChars).toBe(0)
    expect(cache.get('a')).toBeUndefined()
  })
})
