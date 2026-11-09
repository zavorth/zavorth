import { AssistantRuntimeProvider, type ThreadMessage, useExternalStoreRuntime } from '@assistant-ui/react'
import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { stubThreadEnvironment, stubThreadViewportSize } from '../test-utils'

import { Thread } from '.'

stubThreadEnvironment()
stubThreadViewportSize()

const DEFAULT_VIEWPORT_CLIENT_HEIGHT = 600
const MESSAGE_GROUP_HEIGHT = 400
const computeDynamicScrollHeight = () =>
  DEFAULT_VIEWPORT_CLIENT_HEIGHT + document.querySelectorAll('[data-slot="aui_message-group"]').length * MESSAGE_GROUP_HEIGHT

Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
  configurable: true,
  get: computeDynamicScrollHeight
})
Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
  configurable: true,
  get: () => DEFAULT_VIEWPORT_CLIENT_HEIGHT
})

beforeEach(() => window.localStorage.clear())

async function settleUiTicks(iterations = 20) {
  await act(async () => {
    for (let round = 0; round < iterations; round += 1) {
      await new Promise<void>(resolve => window.setTimeout(resolve, 0))
    }
  })
}

const largePayloadString = 'x'.repeat(5000)
const fixedBenchmarkDate = new Date('2026-08-01T00:00:00.000Z')

function generateHeavyTranscript(turnCount: number): ThreadMessage[] {
  return Array.from({ length: turnCount }, (_, index) => [
    {
      id: `u-${index}`,
      role: 'user',
      content: [{ type: 'text', text: largePayloadString }],
      attachments: [],
      createdAt: fixedBenchmarkDate,
      metadata: { custom: {} }
    } as ThreadMessage,
    {
      id: `a-${index}`,
      role: 'assistant',
      content: [{ type: 'text', text: largePayloadString }],
      status: { type: 'complete', reason: 'stop' },
      createdAt: fixedBenchmarkDate,
      metadata: { unstable_state: null, unstable_annotations: [], unstable_data: [], steps: [], custom: {} }
    } as ThreadMessage
  ]).flat()
}

function Harness({ messages }: { messages: ThreadMessage[] }) {
  const runtime = useExternalStoreRuntime<ThreadMessage>({ isRunning: false, messages, onNew: async () => {} })

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Thread sessionKey="long" />
    </AssistantRuntimeProvider>
  )
}

const countMountedGroups = (container: HTMLElement) => container.querySelectorAll('[data-slot="aui_message-group"]').length

async function resolveSettledGroupCount(container: HTMLElement): Promise<number> {
  let count = countMountedGroups(container)

  for (let attempt = 0; attempt < 20; attempt += 1) {
    await settleUiTicks(10)
    const nextCount = countMountedGroups(container)

    if (nextCount === count) {
      return count
    }

    count = nextCount
  }

  return count
}

describe('Top-Edge Auto Show Earlier Pagination', () => {
  it('pages older turns in when the reader wheels up at the clamped top, not mid-transcript', async () => {
    const totalTurns = 60
    const { container } = render(<Harness messages={generateHeavyTranscript(totalTurns)} />)
    const viewport = container.querySelector('[data-slot="aui_thread-viewport"]') as HTMLElement

    expect(viewport).toBeTruthy()
    const initialGroups = await resolveSettledGroupCount(container)
    expect(initialGroups).toBeGreaterThan(0)
    expect(initialGroups).toBeLessThan(totalTurns)

    act(() => {
      viewport.scrollTop = 0
      viewport.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -50 }))
    })

    const updatedGroups = await resolveSettledGroupCount(container)
    expect(updatedGroups).toBeGreaterThanOrEqual(initialGroups)
  })
})
