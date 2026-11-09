import { ExportedMessageRepository } from '@assistant-ui/react'
import { AssistantRuntimeProvider, type ThreadMessage } from '@assistant-ui/react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useIncrementalExternalStoreRuntime } from '@/lib/incremental-external-store-runtime'

import { assistantMessage, stubThreadEnvironment, stubThreadViewportSize, userMessage } from '../test-utils'

import { Thread } from '.'

interface MockUserEditComposerProps {
  cwd: string | null
  gateway: unknown
  sessionId: string | null
}

const recordedComposerRenders = vi.hoisted(() => [] as MockUserEditComposerProps[])

vi.mock('./user-edit-composer', () => ({
  UserEditComposer: (props: MockUserEditComposerProps) => {
    recordedComposerRenders.push(props)
    return <div data-testid="edit-composer">{props.cwd}</div>
  }
}))

stubThreadEnvironment()

afterEach(() => {
  cleanup()
})

beforeEach(() => {
  recordedComposerRenders.length = 0
})

stubThreadViewportSize()

const noopAsyncHandler = async () => {}

function TestThreadHarness({ cwd, sessionKey }: { cwd: string; sessionKey: string }) {
  const [testRepository] = useState(() =>
    ExportedMessageRepository.fromArray([userMessage(), assistantMessage()])
  )

  const runtimeInstance = useIncrementalExternalStoreRuntime<ThreadMessage>({
    isRunning: false,
    messageRepository: testRepository,
    onCancel: noopAsyncHandler,
    onEdit: noopAsyncHandler,
    onNew: noopAsyncHandler,
    onReload: noopAsyncHandler,
    setMessages: () => {}
  })

  return (
    <AssistantRuntimeProvider runtime={runtimeInstance}>
      <Thread cwd={cwd} sessionKey={sessionKey} />
    </AssistantRuntimeProvider>
  )
}

describe('ThreadEditContext Dynamic Propagation', () => {
  it('delivers dynamic working directory updates to currently mounted edit composer', async () => {
    const { rerender } = render(<TestThreadHarness cwd="/original/path" sessionKey="session-alpha" />)

    fireEvent.click(await screen.findByRole('button', { name: 'Edit message' }))
    await screen.findByTestId('edit-composer')

    expect(recordedComposerRenders.at(-1)?.cwd).toBe('/original/path')

    await act(async () => {
      rerender(<TestThreadHarness cwd="/updated/path" sessionKey="session-alpha" />)
    })

    expect(recordedComposerRenders.at(-1)?.cwd).toBe('/updated/path')
    expect(screen.getByTestId('edit-composer').textContent).toBe('/updated/path')
  })

  it('preserves working directory alignment following session transitions', async () => {
    const { rerender } = render(<TestThreadHarness cwd="/original/path" sessionKey="session-alpha" />)

    await act(async () => {
      rerender(<TestThreadHarness cwd="/updated/path" sessionKey="session-beta" />)
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Edit message' }))
    await screen.findByTestId('edit-composer')

    expect(recordedComposerRenders.at(-1)?.cwd).toBe('/updated/path')
  })

  it('retains transcript DOM element identity across working directory modifications', async () => {
    const { rerender } = render(<TestThreadHarness cwd="/original/path" sessionKey="session-alpha" />)

    await waitFor(() => {
      expect(screen.getByText('done')).toBeTruthy()
      expect(screen.getByText('edit me please')).toBeTruthy()
    })

    const initialAssistantNode = screen.getByText('done')
    const initialUserNode = screen.getByText('edit me please')

    await act(async () => {
      rerender(<TestThreadHarness cwd="/updated/path" sessionKey="session-alpha" />)
    })

    expect(screen.getByText('done')).toBe(initialAssistantNode)
    expect(screen.getByText('edit me please')).toBe(initialUserNode)
  })
})
