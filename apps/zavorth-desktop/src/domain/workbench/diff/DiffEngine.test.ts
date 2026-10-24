import { describe, expect, it } from 'vitest'
import { DiffEngine } from './DiffEngine'

describe('DiffEngine', () => {
  const engine = new DiffEngine({ contextLines: 2 })

  it('returns empty hunks for identical text', () => {
    const text = 'line 1\nline 2\nline 3'
    const hunks = engine.computeUnifiedDiff(text, text)
    expect(hunks).toEqual([])
    const summary = engine.computeSummary(hunks)
    expect(summary).toEqual({
      additions: 0,
      deletions: 0,
      modifications: 0,
      hunkCount: 0
    })
  })

  it('handles empty original text (pure additions)', () => {
    const hunks = engine.computeUnifiedDiff('', 'line 1\nline 2')
    expect(hunks.length).toBe(1)
    const summary = engine.computeSummary(hunks)
    expect(summary.additions).toBe(2)
    expect(summary.deletions).toBe(0)
    expect(summary.hunkCount).toBe(1)
    expect(hunks[0].lines.every(l => l.kind === 'addition')).toBe(true)
  })

  it('handles empty modified text (pure deletions)', () => {
    const hunks = engine.computeUnifiedDiff('alpha\nbeta\ngamma', '')
    expect(hunks.length).toBe(1)
    const summary = engine.computeSummary(hunks)
    expect(summary.additions).toBe(0)
    expect(summary.deletions).toBe(3)
    expect(summary.hunkCount).toBe(1)
    expect(hunks[0].lines.every(l => l.kind === 'deletion')).toBe(true)
  })

  it('identifies modifications and maintains surrounding context', () => {
    const original = 'first\nsecond\nthird\nfourth\nfifth'
    const modified = 'first\nsecond\nUPDATED\nfourth\nfifth'

    const hunks = engine.computeUnifiedDiff(original, modified)
    expect(hunks.length).toBe(1)

    const summary = engine.computeSummary(hunks)
    expect(summary.additions).toBe(1)
    expect(summary.deletions).toBe(1)
    expect(summary.modifications).toBe(1)

    const lines = hunks[0].lines
    expect(lines.some(l => l.kind === 'deletion' && l.text === 'third')).toBe(true)
    expect(lines.some(l => l.kind === 'addition' && l.text === 'UPDATED')).toBe(true)
    expect(lines.some(l => l.kind === 'context' && l.text === 'second')).toBe(true)
    expect(lines.some(l => l.kind === 'context' && l.text === 'fourth')).toBe(true)
  })

  it('computes split diff rows with aligned additions and deletions', () => {
    const original = 'A\nB\nC'
    const modified = 'A\nB_MODIFIED\nC'

    const hunks = engine.computeUnifiedDiff(original, modified)
    const splitRows = engine.computeSplitRows(hunks)

    expect(splitRows.length).toBeGreaterThanOrEqual(3)
    const modifiedRow = splitRows.find(
      r => r.oldLine?.kind === 'deletion' && r.newLine?.kind === 'addition'
    )
    expect(modifiedRow).toBeDefined()
    expect(modifiedRow?.oldLine?.text).toBe('B')
    expect(modifiedRow?.newLine?.text).toBe('B_MODIFIED')
  })

  it('normalizes CRLF line breaks seamlessly', () => {
    const crlf = 'line 1\r\nline 2\r\nline 3'
    const lf = 'line 1\nline 2\nline 3'

    const hunks = engine.computeUnifiedDiff(crlf, lf)
    expect(hunks).toEqual([])
  })
})
