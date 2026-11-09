import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as focusModule from '@/app/chat/composer/focus'
import {
  $frozenContextSummary,
  $isSideChatOpen,
  $sideChatMessages,
  addSideChatMessage,
  clearSideChat,
  closeSideChat,
  openSideChat
} from '@/store/side-chat'

import { SideChatDrawer } from './SideChatDrawer'

describe('SideChatDrawer', () => {
  beforeEach(() => {
    clearSideChat()
    closeSideChat()
    $frozenContextSummary.set(null)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renders closed drawer with translate-x-full', () => {
    const { container } = render(<SideChatDrawer />)
    const aside = container.querySelector('aside')
    expect(aside?.className).toContain('translate-x-full')
  })

  it('renders open drawer when isSideChatOpen is true', () => {
    openSideChat('session-1', { messageCount: 8 })
    const { container } = render(<SideChatDrawer />)
    const aside = container.querySelector('aside')
    expect(aside?.className).toContain('translate-x-0')
    expect(screen.getByText('Side Chat')).toBeDefined()
    expect(screen.getByText('Fork-on-read')).toBeDefined()
    expect(screen.getByText(/8 messages inherited/)).toBeDefined()
  })

  it('submits a user question in isolated scope', () => {
    openSideChat('session-1')
    render(<SideChatDrawer />)

    const textarea = screen.getByPlaceholderText('Ask side question in isolated context...')
    fireEvent.change(textarea, { target: { value: 'How to sort by timestamp?' } })

    const sendButton = screen.getByLabelText('Send message')
    fireEvent.click(sendButton)

    expect(screen.getByText('How to sort by timestamp?')).toBeDefined()
  })

  it('inserts assistant conclusion into main chat via focus bus on button click', () => {
    const insertSpy = vi.spyOn(focusModule, 'requestComposerInsert').mockImplementation(() => undefined)
    const focusSpy = vi.spyOn(focusModule, 'requestComposerFocus').mockImplementation(() => undefined)

    openSideChat('session-1')
    addSideChatMessage('assistant', 'Here is the optimal algorithm solution.')

    render(<SideChatDrawer />)

    expect(screen.getByText('Here is the optimal algorithm solution.')).toBeDefined()

    const insertButton = screen.getByLabelText('Insert into Main Chat')
    fireEvent.click(insertButton)

    expect(insertSpy).toHaveBeenCalledWith('Here is the optimal algorithm solution.', {
      mode: 'block',
      target: 'active'
    })
    expect(focusSpy).toHaveBeenCalledWith('active')
  })
})
