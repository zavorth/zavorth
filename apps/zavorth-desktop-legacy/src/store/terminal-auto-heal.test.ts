import { describe, expect, it, beforeEach } from 'vitest'
import {
  $activeTerminalFailure,
  $isAutoHealing,
  dismissTerminalFailure,
  reportTerminalFailure,
  triggerAutoHeal
} from './terminal-auto-heal'
import type { TerminalFailure } from '../domain/workbench/terminal/TerminalFailureTypes'

describe('terminal-auto-heal store', () => {
  const dummyFailure: TerminalFailure = {
    id: 'tf-1',
    command: 'npm run test',
    exitCode: 1,
    rawOutput: 'Error: failed',
    errorSummary: 'Error: failed',
    relevantFiles: ['src/index.ts'],
    timestamp: Date.now(),
    kind: 'generic'
  }

  beforeEach(() => {
    dismissTerminalFailure()
  })

  it('initializes with null active failure', () => {
    expect($activeTerminalFailure.get()).toBeNull()
    expect($isAutoHealing.get()).toBe(false)
  })

  it('reports failure and allows dismissal', () => {
    reportTerminalFailure(dummyFailure)
    expect($activeTerminalFailure.get()).toEqual(dummyFailure)

    dismissTerminalFailure()
    expect($activeTerminalFailure.get()).toBeNull()
  })

  it('triggers auto heal and invokes callback with payload', () => {
    reportTerminalFailure(dummyFailure)

    let capturedPrompt = ''
    triggerAutoHeal(dummyFailure, prompt => {
      capturedPrompt = prompt
    })

    expect(capturedPrompt).toContain('Zavorth Auto-Heal')
    expect(capturedPrompt).toContain('src/index.ts')
    expect($activeTerminalFailure.get()).toBeNull()
  })
})
