import { describe, expect, it } from 'vitest'
import { clampHtmlNestingDepth } from './markdown-html-depth'

describe('clampHtmlNestingDepth Recursion Shield', () => {
  it('returns plain text without tags by exact reference identity', () => {
    const raw = 'C:\\Windows\\System32 is 12 GB, and 5 < 7 is true'
    expect(clampHtmlNestingDepth(raw)).toBe(raw)
  })

  it('leaves standard shallow markup intact by identity', () => {
    const validMarkup = '<div class="a"><p>A <b>bold</b> claim</p></div>'
    expect(clampHtmlNestingDepth(validMarkup)).toBe(validMarkup)
  })

  it('preserves extensive sequences of balanced tags without exceeding stack depth', () => {
    const wideContent = '<b>x</b>'.repeat(20_000)
    expect(clampHtmlNestingDepth(wideContent)).toBe(wideContent)
  })

  it('ignores void elements without increasing nesting depth count', () => {
    const voidStream = '<br>'.repeat(20_000)
    expect(clampHtmlNestingDepth(voidStream)).toBe(voidStream)
  })

  it('ignores self-closing custom elements', () => {
    const selfClosingStream = '<custom-el />'.repeat(20_000)
    expect(clampHtmlNestingDepth(selfClosingStream)).toBe(selfClosingStream)
  })

  it('escapes unclosed tags exceeding maximum nesting threshold into literal text', () => {
    const overflowInput = 'Let' + '<unk>'.repeat(16_383)
    const result = clampHtmlNestingDepth(overflowInput)

    expect(result).toContain('&lt;unk>')
    expect(result.startsWith('Let<unk>')).toBe(true)
  })

  it('escapes unclosed standard html container elements', () => {
    const result = clampHtmlNestingDepth('<div>'.repeat(5_000))
    expect(result).toContain('&lt;div>')
  })

  it('maintains normal markup before threshold and only escapes past overflow boundary', () => {
    const payload = clampHtmlNestingDepth('<unk>'.repeat(5_000))
    const safePrefix = payload.slice(0, payload.indexOf('&lt;'))

    expect(safePrefix).toBe('<unk>'.repeat(safePrefix.length / '<unk>'.length))
    expect(safePrefix.length).toBeLessThan('<unk>'.repeat(5_000).length)
  })

  it('resets depth properly when elements are closed sequentially', () => {
    const sequential = '<div>x</div>'.repeat(10_000)
    expect(clampHtmlNestingDepth(sequential)).toBe(sequential)
  })
})
