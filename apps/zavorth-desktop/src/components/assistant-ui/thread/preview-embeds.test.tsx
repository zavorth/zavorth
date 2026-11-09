import { AssistantRuntimeProvider, type ThreadMessage, useExternalStoreRuntime } from '@assistant-ui/react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Thread } from '.'

const fixtureCreatedAt = new Date('2026-05-01T00:00:00.000Z')

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal('ResizeObserver', MockResizeObserver)
vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
  window.setTimeout(() => callback(performance.now()), 0)
)
vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id))
vi.stubGlobal('CSS', { escape: (str: string) => str })

Element.prototype.scrollTo = function scrollTo() {}

Element.prototype.animate = function animate() {
  return { cancel() {}, finished: Promise.resolve() } as unknown as Animation
}

afterEach(() => {
  cleanup()
})

const defaultAssistantMetadata = {
  unstable_state: null,
  unstable_annotations: [],
  unstable_data: [],
  steps: [],
  custom: {}
}

function createUserMessage(id: string, text: string): ThreadMessage {
  return {
    id,
    role: 'user',
    content: [{ type: 'text', text }],
    attachments: [],
    createdAt: fixtureCreatedAt,
    metadata: { custom: {} }
  } as ThreadMessage
}

function createAssistantMessage(id: string, text: string, isRunning: boolean): ThreadMessage {
  return {
    id,
    role: 'assistant',
    content: text ? [{ type: 'text', text }] : [],
    status: isRunning ? { type: 'running' } : { type: 'complete', reason: 'stop' },
    createdAt: fixtureCreatedAt,
    metadata: defaultAssistantMetadata
  } as ThreadMessage
}

function TestRuntimeHarness({ messages }: { messages: ThreadMessage[] }) {
  const runtime = useExternalStoreRuntime<ThreadMessage>({
    messages,
    isRunning: messages.at(-1)?.status?.type === 'running',
    onNew: async () => {}
  })

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Thread />
    </AssistantRuntimeProvider>
  )
}

const SAMPLE_LINK_URL = 'https://example.com/docs'
const MARKDOWN_WITH_PREVIEW = `Serving now: [Preview: example](#preview/${SAMPLE_LINK_URL})`

describe('Settled-Turn Link Previews', () => {
  it('renders the embed once the turn has settled', async () => {
    const { container } = render(
      <TestRuntimeHarness messages={[createUserMessage('u1', 'start it'), createAssistantMessage('a1', MARKDOWN_WITH_PREVIEW, false)]} />
    )

    await screen.findByText('Serving now:', { exact: false })
    expect(container.querySelector(`[title="${SAMPLE_LINK_URL}"]`)).toBeTruthy()
  })

  it('does not render the embed while the turn is still running', async () => {
    const { container } = render(
      <TestRuntimeHarness messages={[createUserMessage('u1', 'start it'), createAssistantMessage('a1', MARKDOWN_WITH_PREVIEW, true)]} />
    )

    await screen.findByText('Serving now:', { exact: false })
    expect(container.querySelector(`[title="${SAMPLE_LINK_URL}"]`)).toBeNull()
  })
})
