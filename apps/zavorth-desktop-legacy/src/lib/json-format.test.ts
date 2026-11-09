import { describe, expect, it } from 'vitest'
import { tryFormatJson } from './json-format'

describe('tryFormatJson Pretty Printer', () => {
  it('indents minified valid json structures with two spaces', () => {
    expect(tryFormatJson('{"a":1,"b":[2,3]}')).toEqual({
      ok: true,
      text: '{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}'
    })
  })

  it('preserves whitespace-only input without formatting failures', () => {
    expect(tryFormatJson('   ')).toEqual({ ok: true, text: '   ' })
  })

  it('captures parsing faults gracefully returning informative error text', () => {
    const failureResult = tryFormatJson('{invalidJson')

    expect(failureResult.ok).toBe(false)
    if (!failureResult.ok) {
      expect(failureResult.error.length).toBeGreaterThan(0)
    }
  })
})
