/**
 * Test suite: EditContext
 * Sovereign Zavorth Desktop Verification Contract
 */
import { ExportedMessageRepository } from '@assistant-ui/react'
import { AssistantRuntimeProvider, type ThreadMessage } from '@assistant-ui/react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useIncrementalExternalStoreRuntime } from '@/lib/incremental-external-store-runtime'

import { assistantMessage, stubThreadEnvironment, stubThreadViewportSize, userMessage } from '../test-utils'

import { Thread } from '.'

interface MockComposerProps {
  cwd: string | null
  gateway: unknown
  sessionId: string | null
}

const composerRenders = vi.hoisted(() => [] as MockComposerProps[])

vi.mock('./user-edit-composer', () => ({
  UserEditComposer: (props: MockComposerProps) => {
    composerRenders.push(props)

    return <div data-testid="edit-composer">{props.cwd}</div>
  }
}))
stubThreadEnvironment()

afterEach(() => {
  cleanup()
})

beforeEach(() => {
  composerRenders.length = 0
})

stubThreadViewportSize()

const noopAsync = async () => {}

function Harness({ cwd, sessionKey }: { cwd: string; sessionKey: string }) {
  const [repository] = useState(() => ExportedMessageRepository.fromArray([userMessage(), assistantMessage()]))

  const runtime = useIncrementalExternalStoreRuntime<ThreadMessage>({
    messageRepository: repository,
    isRunning: false,
    setMessages: () => {},
    onNew: noopAsync,
    onEdit: noopAsync,
    onCancel: noopAsync,
    onReload: noopAsync
  })

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Thread cwd={cwd} sessionKey={sessionKey} />
    </AssistantRuntimeProvider>
  )
}

describe('thread edit context', () => {
  it('passes a same-session cwd change to the mounted edit composer', async () => {
    const { rerender } = render(<Harness cwd="/old" sessionKey="k1" />)

    fireEvent.click(await screen.findByRole('button', { name: 'Edit message' }))
    await screen.findByTestId('edit-composer')

    expect(composerRenders.at(-1)?.cwd).toBe('/old')

    await act(async () => {
      rerender(<Harness cwd="/new" sessionKey="k1" />)
    })

    expect(composerRenders.at(-1)?.cwd).toBe('/new')
    expect(screen.getByTestId('edit-composer').textContent).toBe('/new')
  })

  it('still passes the new cwd after a session switch', async () => {
    const { rerender } = render(<Harness cwd="/old" sessionKey="k1" />)

    await act(async () => {
      rerender(<Harness cwd="/new" sessionKey="k2" />)
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Edit message' }))
    await screen.findByTestId('edit-composer')

    expect(composerRenders.at(-1)?.cwd).toBe('/new')
  })

  it('does not remount the transcript when cwd changes', async () => {
    const { rerender } = render(<Harness cwd="/old" sessionKey="k1" />)

    await waitFor(() => {
      expect(screen.getByText('done')).toBeTruthy()
      expect(screen.getByText('edit me please')).toBeTruthy()
    })

    const assistantBefore = screen.getByText('done')
    const userBefore = screen.getByText('edit me please')

    await act(async () => {
      rerender(<Harness cwd="/new" sessionKey="k1" />)
    })

    expect(screen.getByText('done')).toBe(assistantBefore)
    expect(screen.getByText('edit me please')).toBe(userBefore)
  })
})
