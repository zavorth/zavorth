import { describe, expect, it } from 'vitest'
import { AutoHealDispatcher } from './AutoHealDispatcher'
import type { TerminalFailure } from './TerminalFailureTypes'

describe('AutoHealDispatcher', () => {
  const dispatcher = new AutoHealDispatcher()

  const sampleFailure: TerminalFailure = {
    id: 'tf-123',
    command: 'npm run test',
    exitCode: 1,
    rawOutput: 'AssertionError: expected false to be true\nat src/app/main.ts:24',
    errorSummary: 'AssertionError: expected false to be true',
    relevantFiles: ['tests/main.test.ts', 'src/app/main.ts'],
    timestamp: Date.now(),
    kind: 'test-failure'
  }

  it('prefers src files when resolving target file', () => {
    const target = dispatcher.resolvePrimaryTargetFile(sampleFailure.relevantFiles)
    expect(target).toBe('src/app/main.ts')
  })

  it('generates structured prompt payload for agent', () => {
    const payload = dispatcher.createAutoHealPayload(sampleFailure)

    expect(payload.targetFile).toBe('src/app/main.ts')
    expect(payload.prompt).toContain('Zavorth Auto-Heal')
    expect(payload.prompt).toContain('`npm run test`')
    expect(payload.prompt).toContain('AssertionError: expected false to be true')
    expect(payload.prompt).toContain('`src/app/main.ts`')
  })

  it('handles failures without detected files gracefully', () => {
    const blindFailure: TerminalFailure = {
      ...sampleFailure,
      relevantFiles: []
    }
    const payload = dispatcher.createAutoHealPayload(blindFailure)

    expect(payload.targetFile).toBeNull()
    expect(payload.prompt).toContain('Identify the failing module')
  })
})
