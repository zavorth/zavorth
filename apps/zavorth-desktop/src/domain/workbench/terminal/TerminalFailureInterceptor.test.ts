import { describe, expect, it } from 'vitest'
import { TerminalFailureInterceptor } from './TerminalFailureInterceptor'

describe('TerminalFailureInterceptor', () => {
  const interceptor = new TerminalFailureInterceptor()

  it('strips ANSI color and control characters', () => {
    const raw = '\u001b[31mError:\u001b[39m \u001b[1mTest failed\u001b[22m'
    const clean = interceptor.stripAnsi(raw)
    expect(clean).toBe('Error: Test failed')
  })

  it('returns null when output is empty or zero exit without error', () => {
    expect(interceptor.inspectOutput('')).toBeNull()
    expect(interceptor.inspectOutput('Everything succeeded smoothly', 'echo hi', 0)).toBeNull()
  })

  it('detects test failure and extracts failing file', () => {
    const output = `
      $ npx jest tests/domain/providers/MediaContentNegotiator.test.ts
      FAIL tests/domain/providers/MediaContentNegotiator.test.ts
        ● MediaContentNegotiator › throws simulated network exception

          AssertionError: expected 200 to be 500

            at Object.<anonymous> (tests/domain/providers/MediaContentNegotiator.test.ts:42:12)
    `
    const failure = interceptor.inspectOutput(output, 'npm test', 1)
    expect(failure).not.toBeNull()
    expect(failure?.kind).toBe('test-failure')
    expect(failure?.errorSummary).toContain('AssertionError: expected 200 to be 500')
    expect(failure?.relevantFiles).toContain('tests/domain/providers/MediaContentNegotiator.test.ts')
  })

  it('detects syntax error with line and column', () => {
    const output = `
      src/index.ts:15:3 - error TS1005: ';' expected.
      SyntaxError: Unexpected token '}'
    `
    const failure = interceptor.inspectOutput(output, 'tsc', 2)
    expect(failure).not.toBeNull()
    expect(failure?.kind).toBe('syntax-error')
    expect(failure?.errorSummary).toContain("SyntaxError: Unexpected token '}'")
    expect(failure?.relevantFiles).toContain('src/index.ts')
  })

  it('detects runtime exception from stack trace', () => {
    const output = `
      TypeError: Cannot read properties of undefined (reading 'length')
          at DocumentModel.calculateLineCount (apps/workbench/DocumentModel.ts:92:14)
    `
    const failure = interceptor.inspectOutput(output, 'node run.js', 1)
    expect(failure).not.toBeNull()
    expect(failure?.kind).toBe('runtime-exception')
    expect(failure?.errorSummary).toContain("TypeError: Cannot read properties of undefined (reading 'length')")
    expect(failure?.relevantFiles).toContain('apps/workbench/DocumentModel.ts')
  })
})
