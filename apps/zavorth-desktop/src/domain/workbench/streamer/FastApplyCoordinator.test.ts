import { describe, expect, it } from 'vitest'
import { FastApplyCoordinator } from './FastApplyCoordinator'
import { DocumentModel } from '../document/DocumentModel'

describe('FastApplyCoordinator', () => {
  const coordinator = new FastApplyCoordinator()

  it('applies fast replacement cleanly to target range', () => {
    const doc = new DocumentModel({
      id: 'doc-1',
      path: '/src/main.ts',
      name: 'main.ts',
      content: 'line 1\nline 2 (target)\nline 3'
    })

    const result = coordinator.executeFastApply(doc, {
      filePath: '/src/main.ts',
      targetRange: { startLine: 2, endLine: 2 },
      replacementCode: 'line 2 (MODIFIED BY ZAVORTH)'
    })

    expect(result.updatedDocument.isDirty).toBe(true)
    expect(result.updatedDocument.currentContent).toContain('MODIFIED BY ZAVORTH')
    expect(result.summary.additions).toBe(1)
    expect(result.summary.deletions).toBe(1)
    expect(result.streamerState.status).toBe('completed')
  })

  it('simulates progressive streaming steps', () => {
    const doc = new DocumentModel({
      id: 'doc-2',
      path: '/src/app.ts',
      name: 'app.ts',
      content: 'hello'
    })

    const steps = coordinator.simulateStreamingSteps(doc, {
      filePath: '/src/app.ts',
      targetRange: { startLine: 1, endLine: 1 },
      replacementCode: 'const x = 12345'
    }, 4)

    expect(steps.length).toBe(6)
    expect(steps[0].status).toBe('streaming')
    expect(steps[steps.length - 1].status).toBe('completed')
    expect(steps[steps.length - 1].progress).toBe(100)
  })
})
