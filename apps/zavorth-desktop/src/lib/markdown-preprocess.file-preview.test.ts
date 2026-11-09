import { describe, expect, it } from 'vitest'
import { normalizeFilePreviewMath } from '@/lib/markdown-preprocess'

describe('normalizeFilePreviewMath File Preview Math Transformer', () => {
  it('preserves single-dollar inline math expressions untouched', () => {
    expect(normalizeFilePreviewMath('Price is $x^2 + y^2$ today')).toBe('Price is $x^2 + y^2$ today')
  })

  it('escapes currency notation to prevent erroneous math parser triggers', () => {
    const formatted = normalizeFilePreviewMath('Rent $500 and utilities $150.')
    expect(formatted).toContain('\\$500')
    expect(formatted).toContain('\\$150')
  })

  it('preserves dollar tokens inside fenced code blocks', () => {
    const fenced = ['Before', '```bash', 'echo $HOME', 'echo $PATH', '```', 'After'].join('\n')
    expect(normalizeFilePreviewMath(fenced)).toBe(fenced)
  })

  it('preserves dollar tokens inside inline code spans', () => {
    expect(normalizeFilePreviewMath('Run `echo $HOME` now')).toBe('Run `echo $HOME` now')
  })

  it('normalizes bracketed latex delimiters into standard dollar syntax', () => {
    expect(normalizeFilePreviewMath('A formula \\(x + 1\\) inline.')).toBe('A formula $x + 1$ inline.')
  })

  it('preserves math language code blocks for direct renderer processing', () => {
    const mathFence = ['```math', 'E = mc^2', '```'].join('\n')
    expect(normalizeFilePreviewMath(mathFence)).toBe(mathFence)
  })

  it('retains prose citation references and bare urls verbatim', () => {
    const rawProse = 'See [3] and https://example.com'
    expect(normalizeFilePreviewMath(rawProse)).toBe(rawProse)
  })

  it('preserves explicit reasoning tags inside user file prose', () => {
    const authorFile = '<reasoning>keep me</reasoning>'
    expect(normalizeFilePreviewMath(authorFile)).toBe(authorFile)
  })
})
