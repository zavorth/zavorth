import { describe, expect, it } from 'vitest'
import { preprocessMarkdown } from './markdown-preprocess'
import {
  linkifySessionRefs,
  parseSessionRefValue,
  sessionMarkdownHref,
  sessionRefCacheKey,
  sessionRefFallbackLabel,
  sessionRefFromMarkdownHref,
  splitSessionRefValue
} from './session-refs'

describe('parseSessionRefValue Syntax Parser', () => {
  it('correctly disassembles profile prefix and session uuid', () => {
    expect(parseSessionRefValue('work/20260101_abc123')).toEqual({
      profile: 'work',
      sessionId: '20260101_abc123'
    })
  })

  it('treats unadorned identifiers as pure session ids', () => {
    expect(parseSessionRefValue('20260101_abc123')).toEqual({
      sessionId: '20260101_abc123'
    })
  })
})

describe('sessionRefFallbackLabel Presentation Formatter', () => {
  it('abbreviates identifiers exceeding 10 characters with ellipsis', () => {
    expect(sessionRefFallbackLabel('default/20260610_120000_abcdef')).toBe('20260610…')
  })

  it('preserves compact identifiers intact', () => {
    expect(sessionRefFallbackLabel('work/abc123')).toBe('abc123')
  })
})

describe('sessionRefCacheKey Deduplication Helper', () => {
  it('distinguishes identical session ids when assigned to distinct profiles', () => {
    expect(sessionRefCacheKey('work/abc')).not.toBe(sessionRefCacheKey('home/abc'))
  })

  it('evaluates to empty string for empty inputs', () => {
    expect(sessionRefCacheKey('   ')).toBe('')
  })
})

describe('splitSessionRefValue Boundary Splitter', () => {
  it('strips trailing punctuation from non-fenced tokens', () => {
    expect(splitSessionRefValue('default/abc123.')).toEqual({
      trailing: '.',
      value: 'default/abc123'
    })
  })

  it('protects enclosed backtick tokens without stripping internals', () => {
    expect(splitSessionRefValue('`my session`')).toEqual({
      trailing: '',
      value: 'my session'
    })
  })
})

describe('session markdown hrefs Protocol Adapter', () => {
  it('encodes and recovers session references reliably via uri fragments', () => {
    const generatedHref = sessionMarkdownHref('work/20260101_abc123')
    expect(generatedHref).toBe('#session/work%2F20260101_abc123')
    expect(sessionRefFromMarkdownHref(generatedHref)).toBe('work/20260101_abc123')
  })

  it('returns null for non-session anchor fragments', () => {
    expect(sessionRefFromMarkdownHref('#preview/sample')).toBeNull()
    expect(sessionRefFromMarkdownHref('https://example.com')).toBeNull()
    expect(sessionRefFromMarkdownHref(undefined)).toBeNull()
  })
})

describe('linkifySessionRefs Auto-Link Transformer', () => {
  it('transforms bare session references into anchor markdown tags', () => {
    expect(linkifySessionRefs('see @session:work/20260101_abc123 next')).toBe(
      'see [20260101…](#session/work%2F20260101_abc123) next'
    )
  })

  it('retains prose terminal punctuation outside transformed markdown link', () => {
    expect(linkifySessionRefs('see @session:default/abc123.')).toBe('see [abc123](#session/default%2Fabc123).')
  })

  it('keeps text without references unmodified', () => {
    const raw = 'plain message with no tokens'
    expect(linkifySessionRefs(raw)).toBe(raw)
  })

  it('ignores email-like patterns and url slash prefixes', () => {
    expect(linkifySessionRefs('me@session:abc')).toBe('me@session:abc')
    expect(linkifySessionRefs('a/@session:abc')).toBe('a/@session:abc')
  })

  it('bypasses tokens that already reside inside markdown anchors', () => {
    const input = '[existing link](@session:work/abc123)'
    expect(linkifySessionRefs(input)).toBe(input)
  })
})

describe('preprocessMarkdown session refs Integration Pipeline', () => {
  it('linkifies references in raw prose markdown', () => {
    expect(preprocessMarkdown('Context is in @session:work/20260101_abc123 there.')).toContain(
      '[20260101…](#session/work%2F20260101_abc123)'
    )
  })

  it('skips transformation within inline code backticks', () => {
    const codeSpan = 'Type `@session:work/20260101_abc123` to link a chat.'
    const result = preprocessMarkdown(codeSpan)
    expect(result).toContain('`@session:work/20260101_abc123`')
    expect(result).not.toContain('#session/')
  })

  it('skips transformation within triple-backtick fenced blocks', () => {
    const fenced = ['```text', '@session:work/20260101_abc123', '```'].join('\n')
    const result = preprocessMarkdown(fenced)
    expect(result).toContain('@session:work/20260101_abc123')
    expect(result).not.toContain('#session/')
  })
})
