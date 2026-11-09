import { describe, expect, it } from 'vitest'
import { extractToolErrorMessage, formatToolResultSummary } from './tool-result-summary'

describe('formatToolResultSummary Presentation Formatter', () => {
  it('unwraps nested envelope containers into clean markdown attribute lines', () => {
    const output = formatToolResultSummary({
      success: true,
      result: {
        data: {
          path: '/tmp/demo.txt',
          status: 'ok',
          lines_written: 12,
          checksum: 'abc123'
        }
      }
    })

    expect(output).toContain('- Path: /tmp/demo.txt')
    expect(output).toContain('- Status: ok')
    expect(output).toContain('- Lines Written: 12')
    expect(output).not.toContain('"path"')
  })

  it('formats collections of object items into readable bullet list items', () => {
    const listSummary = formatToolResultSummary([
      { title: 'First result', snippet: 'alpha preview text' },
      { title: 'Second result', status: 'cached' },
      { title: 'Third result', summary: 'more details' },
      { title: 'Fourth result', summary: 'line 4' },
      { title: 'Fifth result', summary: 'line 5' },
      { title: 'Sixth result', summary: 'line 6' },
      { title: 'Seventh result', summary: 'line 7' }
    ])

    expect(listSummary).toContain('- First result - alpha preview text')
    expect(listSummary).toContain('- Second result (cached)')
    expect(listSummary).toContain('- … 1 more item')
  })

  it('bounds lengthy field string values cleanly with ellipsis', () => {
    const summary = formatToolResultSummary({
      message: 'ok',
      details: `prefix ${'x'.repeat(500)}`
    })

    const detailsLine = summary.split('\n').find(line => line.startsWith('- Details:'))

    expect(detailsLine).toBeTruthy()
    expect(detailsLine?.length).toBeLessThan(230)
    expect(detailsLine).toContain('…')
  })

  it('formats stringified json payloads into clean bullet key-value text', () => {
    const summary = formatToolResultSummary(
      JSON.stringify({
        data: {
          title: 'Build report',
          completed: true
        }
      })
    )

    expect(summary).toContain('- Title: Build report')
    expect(summary).toContain('- Completed: true')
  })
})

describe('extractToolErrorMessage Error Extractor', () => {
  it('requires an explicit failure condition before treating returned payload as an error', () => {
    const payload = { output: { error: { message: 'Connection refused' } } }

    for (const normalResult of [payload, { meta: payload }, { success: true, result: payload }]) {
      expect(extractToolErrorMessage(normalResult)).toBe('')
    }

    expect(extractToolErrorMessage({ success: false, result: payload })).toBe('Connection refused')
  })

  it('traverses nested wrapper structures to extract error description', () => {
    const extracted = extractToolErrorMessage({
      success: false,
      result: {
        output: {
          error: {
            message: 'Permission denied writing /tmp/demo.txt'
          }
        }
      }
    })

    expect(extracted).toBe('Permission denied writing /tmp/demo.txt')
  })

  it('does not treat successful response messages as errors', () => {
    const extracted = extractToolErrorMessage({
      success: true,
      message: 'Completed successfully',
      data: { count: 3 }
    })

    expect(extracted).toBe('')
  })
})
