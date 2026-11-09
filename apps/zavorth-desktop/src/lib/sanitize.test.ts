import { describe, expect, it } from 'vitest'
import { gitRef, slug } from './sanitize'

describe('gitRef Name Sanitizer', () => {
  it('converts whitespace into hyphens and preserves directory slashes', () => {
    expect(gitRef('beach vibes')).toBe('beach-vibes')
    expect(gitRef('feat/cool thing')).toBe('feat/cool-thing')
  })

  it('eliminates characters forbidden by git and compresses repeated separators', () => {
    expect(gitRef('wip~^:?*[]')).toBe('wip')
    expect(gitRef('a   b///c..d')).toBe('a-b/c.d')
  })

  it('removes initial separators while keeping trailing separators during typing', () => {
    expect(gitRef('/foo')).toBe('foo')
    expect(gitRef('feat/')).toBe('feat/')
  })
})

describe('slug Text Normalizer', () => {
  it('converts text to lowercase kebab formatting across non-alphanumeric ranges', () => {
    expect(slug('My Profile')).toBe('my-profile')
    expect(slug('a__b  c')).toBe('a-b-c')
  })

  it('strips leading hyphens while allowing trailing ones during live text input', () => {
    expect(slug('--x')).toBe('x')
    expect(slug('work ')).toBe('work-')
  })
})
