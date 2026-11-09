import { describe, expect, it } from 'vitest'
import { DocumentModel } from './DocumentModel'

describe('DocumentModel', () => {
  it('creates clean instance and tracks initial clean state', () => {
    const doc = new DocumentModel({
      id: 'test.ts',
      path: '/workspace/test.ts',
      name: 'test.ts',
      language: 'typescript',
      content: 'const x = 1\nconst y = 2'
    })

    expect(doc.id).toBe('test.ts')
    expect(doc.name).toBe('test.ts')
    expect(doc.isDirty).toBe(false)
    expect(doc.hasPendingChanges).toBe(false)
    expect(doc.lineCount).toBe(2)
    expect(doc.byteSize).toBeGreaterThan(0)
  })

  it('marks model dirty when content changes and computes diff summary', () => {
    const doc = new DocumentModel({
      id: 'test.ts',
      path: '/workspace/test.ts',
      name: 'test.ts',
      content: 'line 1\nline 2'
    })

    const updated = doc.updateContent('line 1\nline 2\nline 3')
    expect(updated.isDirty).toBe(true)
    expect(updated.hasPendingChanges).toBe(true)
    expect(updated.lineCount).toBe(3)

    const summary = updated.computeDiffSummary()
    expect(summary.additions).toBe(1)
    expect(summary.deletions).toBe(0)

    const saved = updated.markSaved()
    expect(saved.isDirty).toBe(false)
    expect(saved.originalContent).toBe(saved.currentContent)

    const reverted = updated.revert()
    expect(reverted.isDirty).toBe(false)
    expect(reverted.currentContent).toBe('line 1\nline 2')
  })
})
