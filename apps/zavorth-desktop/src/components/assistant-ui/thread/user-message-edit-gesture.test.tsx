/**
 * Test suite: UserMessageEditGesture
 * Sovereign Zavorth Desktop Verification Contract
 */
import {
  type AppendMessage,
  AssistantRuntimeProvider,
  ExportedMessageRepository,
  type ThreadMessage
} from '@assistant-ui/react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useIncrementalExternalStoreRuntime } from '@/lib/incremental-external-store-runtime'

import { assistantMessage, stubThreadEnvironment, stubThreadViewportSize, userMessage } from '../test-utils'

import { Thread } from '.'
stubThreadEnvironment()

afterEach(() => {
  cleanup()
})

stubThreadViewportSize()

function Harness({ onEdit }: { onEdit: (message: AppendMessage) => Promise<void> }) {
  const repository = ExportedMessageRepository.fromArray([userMessage(), assistantMessage()])

  const runtime = useIncrementalExternalStoreRuntime<ThreadMessage>({
    messageRepository: repository,
    isRunning: false,
    setMessages: () => {},
    onNew: async () => {},
    onEdit,
    onCancel: async () => {},
    onReload: async () => {}
  })

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Thread cwd={null} gateway={null} sessionId="session-1" />
    </AssistantRuntimeProvider>
  )
}

describe('edit send arrow — macOS click gesture (blur races cancel)', () => {
  it('sends without an uncaught "Composer is not available" when the arrow-click blurs the editor', async () => {
    const uncaught: unknown[] = []

    const onUncaught = (err: unknown) => {
      uncaught.push(err)
    }

    process.on('uncaughtException', onUncaught)

    try {
      const onEdit = vi.fn(async () => {})
      render(<Harness onEdit={onEdit} />)

      fireEvent.click(await screen.findByRole('button', { name: 'Edit message' }))
      const editor = await screen.findByRole('textbox', { name: 'Edit message' })

      await act(async () => {
        editor.focus()
        editor.textContent = 'edited then clicked the arrow'
        fireEvent.input(editor)
      })

      const send = await screen.findByRole('button', { name: 'Send edited message' })

      await act(async () => {
        fireEvent.pointerDown(send)
        editor.blur()
        fireEvent.click(send)
        await new Promise(resolve => setTimeout(resolve, 200))
      })

      await waitFor(() => {
        expect(onEdit).toHaveBeenCalledTimes(1)
      })

      const composerErrors = uncaught.filter(err => /Composer is not available/.test(String(err)))

      expect(composerErrors).toEqual([])
    } finally {
      process.off('uncaughtException', onUncaught)
    }
  })
})
