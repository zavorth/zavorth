import { describe, expect, it } from 'vitest'

import type { ChatMessage } from '@/lib/chat-messages'

import {
  lastVisibleMessageIsUser,
  routedSessionIsLoading,
  ThreadLoadingEvaluationAuthority,
  threadLoadingState
} from './thread-loading'

function createMockChatMessage(id: string, role: ChatMessage['role'], hidden = false): ChatMessage {
  return {
    hidden,
    id,
    parts: [{ text: `${role}:${id}`, type: 'text' }],
    role
  }
}

describe('ThreadLoadingEvaluationAuthority', () => {
  it('signals session loading state when initial conversation is hydrating', () => {
    expect(threadLoadingState(true, true, true, false)).toBe('session')
    expect(
      ThreadLoadingEvaluationAuthority.determineThreadLoadingPhase(true, true, true, false)
    ).toBe('session')
  })

  it('triggers response loading indicator while awaiting assistant answer to visible user turn', () => {
    const messageHistory = [
      createMockChatMessage('u1', 'user'),
      createMockChatMessage('a1', 'assistant', true)
    ]

    expect(lastVisibleMessageIsUser(messageHistory)).toBe(true)
    expect(
      threadLoadingState(false, true, true, lastVisibleMessageIsUser(messageHistory))
    ).toBe('response')
  })

  it('suppresses response loading state when terminal visible turn belongs to assistant', () => {
    const messageHistory = [
      createMockChatMessage('u1', 'user'),
      createMockChatMessage('a1', 'assistant')
    ]

    expect(lastVisibleMessageIsUser(messageHistory)).toBe(false)
    expect(
      threadLoadingState(false, true, true, lastVisibleMessageIsUser(messageHistory))
    ).toBeUndefined()
  })
})

describe('ThreadLoadingEvaluationAuthority: routedSessionIsLoading', () => {
  const defaultCriteria = {
    activeSessionId: 'runtime-1',
    knownHistory: false,
    messagesEmpty: false,
    resumeExhausted: false,
    routeSessionMismatch: false,
    routedSessionView: true
  }

  it('maintains session hydration indicator when established history is pending retrieval', () => {
    expect(
      routedSessionIsLoading({
        ...defaultCriteria,
        knownHistory: true,
        messagesEmpty: true
      })
    ).toBe(true)
  })

  it('allows fresh empty routed drafts to render without persistent loading spinner', () => {
    expect(
      routedSessionIsLoading({
        ...defaultCriteria,
        messagesEmpty: true
      })
    ).toBe(false)
  })
})
