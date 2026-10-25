import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as focusModule from '@/app/chat/composer/focus'

import {
  $frozenContextSummary,
  $isSideChatOpen,
  $sideChatMessages,
  $sideChatParentSessionId,
  addSideChatMessage,
  clearSideChat,
  closeSideChat,
  insertConclusionIntoMainChat,
  openSideChat,
  toggleSideChat
} from './side-chat'

describe('side-chat store', () => {
  beforeEach(() => {
    clearSideChat()
    closeSideChat()
    $sideChatParentSessionId.set(null)
    $frozenContextSummary.set(null)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('opens and closes side chat with frozen parent context', () => {
    expect($isSideChatOpen.get()).toBe(false)

    openSideChat('session-abc', { messageCount: 14, lastUserPrompt: 'Fix API bug' })

    expect($isSideChatOpen.get()).toBe(true)
    expect($sideChatParentSessionId.get()).toBe('session-abc')
    expect($frozenContextSummary.get()?.messageCount).toBe(14)
    expect($frozenContextSummary.get()?.lastUserPrompt).toBe('Fix API bug')

    closeSideChat()
    expect($isSideChatOpen.get()).toBe(false)
  })

  it('toggles side chat open and closed', () => {
    toggleSideChat('session-xyz')
    expect($isSideChatOpen.get()).toBe(true)

    toggleSideChat()
    expect($isSideChatOpen.get()).toBe(false)
  })

  it('adds user and assistant messages and clears them', () => {
    const userMsg = addSideChatMessage('user', 'What does this function do?')
    expect(userMsg.role).toBe('user')
    expect(userMsg.content).toBe('What does this function do?')
    expect($sideChatMessages.get().length).toBe(1)

    const assistantMsg = addSideChatMessage('assistant', 'It calculates SHA-256 hashes.')
    expect(assistantMsg.role).toBe('assistant')
    expect($sideChatMessages.get().length).toBe(2)

    clearSideChat()
    expect($sideChatMessages.get().length).toBe(0)
  })

  it('inserts conclusion into main composer via focus bus', () => {
    const insertSpy = vi.spyOn(focusModule, 'requestComposerInsert').mockImplementation(() => undefined)
    const focusSpy = vi.spyOn(focusModule, 'requestComposerFocus').mockImplementation(() => undefined)

    insertConclusionIntoMainChat('Use AES-GCM for encrypted token storage.')

    expect(insertSpy).toHaveBeenCalledWith('Use AES-GCM for encrypted token storage.', {
      mode: 'block',
      target: 'active'
    })
    expect(focusSpy).toHaveBeenCalledWith('active')
  })
})
