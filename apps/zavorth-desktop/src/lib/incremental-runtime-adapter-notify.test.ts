import { fromThreadMessageLike, getAutoStatus } from '@assistant-ui/core/internal'
import type { ExportedMessageRepository, ExternalStoreAdapter, ThreadMessage } from '@assistant-ui/react'
import { describe, expect, it } from 'vitest'
import { IncrementalExternalStoreRuntimeCore } from './incremental-external-store-runtime'

const TEST_STATUS = getAutoStatus(false, false, false, false, undefined)

function createSampleMessage(id: string, text: string): ThreadMessage {
  return fromThreadMessageLike({ role: 'assistant', content: [{ type: 'text', text }] }, id, TEST_STATUS)
}

function assembleRepository(messages: ThreadMessage[]): ExportedMessageRepository {
  return {
    headId: messages.at(-1)?.id ?? null,
    messages: messages.map((item, idx) => ({
      message: item,
      parentId: idx === 0 ? null : messages[idx - 1].id
    }))
  }
}

function createAdapterFixture(
  messageRepository: ExportedMessageRepository,
  overrides: Partial<ExternalStoreAdapter> = {}
): ExternalStoreAdapter {
  return {
    messageRepository,
    isRunning: false,
    setMessages: () => {},
    onNew: async () => {},
    onCancel: async () => {},
    ...overrides
  } as ExternalStoreAdapter
}

describe('IncrementalExternalStoreThreadRuntimeCore Notification Stability', () => {
  it('does NOT notify subscribers when an identical state adapter object is supplied (infinite loop barrier)', () => {
    const repository = assembleRepository([createSampleMessage('msg-a', 'val-1'), createSampleMessage('msg-b', 'val-2')])
    const core = new IncrementalExternalStoreRuntimeCore(createAdapterFixture(repository))
    const mainThread = core.threads.getMainThreadRuntimeCore()

    let notificationCounter = 0
    mainThread.subscribe(() => {
      notificationCounter += 1
    })

    // Simulate 5 successive render passes providing new object literals with identical internal contents
    for (let renderStep = 0; renderStep < 5; renderStep++) {
      core.setAdapter(createAdapterFixture(repository))
    }

    expect(notificationCounter).toBe(0)
  })

  it('correctly notifies subscribers when repository payload actually mutates', () => {
    const baseRepo = assembleRepository([createSampleMessage('alpha', 'initial')])
    const core = new IncrementalExternalStoreRuntimeCore(createAdapterFixture(baseRepo))
    const mainThread = core.threads.getMainThreadRuntimeCore()

    let notificationCounter = 0
    mainThread.subscribe(() => {
      notificationCounter += 1
    })

    const expandedRepo = assembleRepository([
      createSampleMessage('alpha', 'initial'),
      createSampleMessage('beta', 'expanded')
    ])
    core.setAdapter(createAdapterFixture(expandedRepo))

    expect(notificationCounter).toBeGreaterThan(0)
  })

  it('triggers notification on isRunning state transition', () => {
    const repo = assembleRepository([createSampleMessage('single', 'content')])
    const core = new IncrementalExternalStoreRuntimeCore(createAdapterFixture(repo))
    const mainThread = core.threads.getMainThreadRuntimeCore()

    let notificationCounter = 0
    mainThread.subscribe(() => {
      notificationCounter += 1
    })

    core.setAdapter(createAdapterFixture(repo, { isRunning: true }))

    expect(notificationCounter).toBeGreaterThan(0)
  })

  it('triggers notification on isDisabled toggle', () => {
    const repo = assembleRepository([createSampleMessage('item', 'text')])
    const core = new IncrementalExternalStoreRuntimeCore(createAdapterFixture(repo))
    const mainThread = core.threads.getMainThreadRuntimeCore()

    let notificationCounter = 0
    mainThread.subscribe(() => {
      notificationCounter += 1
    })

    core.setAdapter(createAdapterFixture(repo, { isDisabled: true }))
    expect(notificationCounter).toBeGreaterThan(0)

    const recordedBeforeReset = notificationCounter
    core.setAdapter(createAdapterFixture(repo, { isDisabled: false }))
    expect(notificationCounter).toBeGreaterThan(recordedBeforeReset)

    const recordedAfterReset = notificationCounter
    core.setAdapter(createAdapterFixture(repo, { isDisabled: false }))
    expect(notificationCounter).toBe(recordedAfterReset)
  })

  it('prevents uncontrolled recursion when a subscriber re-triggers setAdapter with identical state', () => {
    const repo = assembleRepository([createSampleMessage('entry', 'content')])
    const core = new IncrementalExternalStoreRuntimeCore(createAdapterFixture(repo))
    const mainThread = core.threads.getMainThreadRuntimeCore()

    let recursionDepth = 0
    mainThread.subscribe(() => {
      recursionDepth += 1
      if (recursionDepth > 25) {
        throw new Error('Fatal cycle detected: unconditional notification loop on identical adapter')
      }
      core.setAdapter(createAdapterFixture(repo))
    })

    core.setAdapter(createAdapterFixture(repo))

    expect(recursionDepth).toBe(0)
  })
})
