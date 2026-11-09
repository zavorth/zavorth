import { describe, it, expect } from 'vitest'
import { createFirstRunSetupGate } from './first-run-setup-gate'
import { runPrimaryBackendStartup } from './primary-backend-startup'

describe('Primary Backend Startup Cancellation & Lifecycle Guard', () => {
  it('terminates initial launch workflow immediately upon abort signal without spawning installer', async () => {
    const abortCtrl = new AbortController()
    const setupGate = createFirstRunSetupGate({ stuckAfterMs: 0 })
    let installerInvoked = false

    const startupWorkflow = runPrimaryBackendStartup({
      assertCurrentAttempt: () => {},
      signal: abortCtrl.signal,
      resolveRemote: async () => null,
      connectRemote: async () => ({}),
      waitForLocalStart: async () => {},
      prepareLocalBackend: () => ({ kind: 'bootstrap-needed' }),
      waitForDecision: backend => setupGate.wait(backend),
      ensureLocalRuntime: async () => {
        installerInvoked = true
        return {}
      }
    })

    for (let cycle = 0; cycle < 20; cycle++) {
      await Promise.resolve()
    }

    expect(setupGate.hasWaiter()).toBe(true)

    let workflowRejected = false
    void startupWorkflow.catch(() => {
      workflowRejected = true
    })

    abortCtrl.abort()

    for (let cycle = 0; cycle < 20; cycle++) {
      await Promise.resolve()
    }

    expect(workflowRejected).toBe(true)

    setupGate.continueLocal()
    await startupWorkflow.catch(() => {})

    expect(installerInvoked).toBe(false)
  })
})
