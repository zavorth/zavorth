import { AssistantRuntimeProvider, type ThreadMessage, useExternalStoreRuntime } from '@assistant-ui/react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { registerFloatingComposer } from '@/app/chat/composer/floating-target'
import { $reactionsEnabled } from '@/store/reactions-enabled'

import { assistantMessage, stubThreadEnvironment } from '../test-utils'

import { Thread } from '.'

stubThreadEnvironment()

function FloatingComposerThreadHarness() {
  const externalRuntime = useExternalStoreRuntime<ThreadMessage>({
    isRunning: false,
    messages: [assistantMessage()],
    onNew: async () => {}
  })

  return (
    <AssistantRuntimeProvider runtime={externalRuntime}>
      <div data-chat-surface="" data-composer-surface-id="surface-alpha">
        <Thread />
        <div data-composer-owner="surface-alpha">
          <div contentEditable data-slot="composer-rich-input" suppressContentEditableWarning tabIndex={-1} />
        </div>
      </div>
    </AssistantRuntimeProvider>
  )
}

let unregisterFloatingTarget: (() => void) | undefined

beforeEach(() => {
  $reactionsEnabled.set(true)
  unregisterFloatingTarget = registerFloatingComposer('surface-alpha', { groupId: 'group-1', target: 'main' })
})

afterEach(() => {
  unregisterFloatingTarget?.()
  unregisterFloatingTarget = undefined
  cleanup()
  $reactionsEnabled.set(false)
})

describe('Assistant Message Reaction Picker Hover Interaction', () => {
  it('maintains active popover presentation as cursor traverses toward reaction controls', async () => {
    render(<FloatingComposerThreadHarness />)

    const renderedMessageElement = (await screen.findByText('done')).closest<HTMLElement>(
      '[data-slot="aui_assistant-message-root"]'
    )
    const pickerTriggerButton = renderedMessageElement?.querySelector<HTMLButtonElement>(
      '[data-slot="aui_msg-reactions"]'
    )

    expect(pickerTriggerButton).toBeTruthy()
    fireEvent.click(pickerTriggerButton!)
    expect(await screen.findByRole('button', { name: '👍' })).toBeTruthy()

    fireEvent.pointerMove(renderedMessageElement!, { buttons: 0, clientX: 40, clientY: 40 })

    expect(screen.queryByRole('button', { name: '👍' })).not.toBeNull()
    expect(pickerTriggerButton?.getAttribute('data-state')).toBe('open')
  })
})
