import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createClientSessionState } from '@/lib/chat-runtime'
import { $activeSessionId, $busy, $messages, $selectedStoredSessionId } from '@/store/session'
import { $sessionStates, dropSessionState, publishSessionState } from '@/store/session-states'

import { PRIMARY_SESSION_VIEW } from './session-view'

const createTestMessage = (id: string, text: string) => ({
  id,
  parts: [{ type: 'text' as const, text }],
  role: 'assistant' as const
})

const createSessionStateFixture = (runtimeId: string, text: string, isBusy: boolean) => ({
  ...createClientSessionState(`stored-${runtimeId}`),
  messages: [createTestMessage(`${runtimeId}-msg`, text)],
  busy: isBusy
})

describe('Primary Session View Isolated Slice Reading', () => {
  beforeEach(() => {
    $sessionStates.set({})
    $activeSessionId.set(null)
    $selectedStoredSessionId.set(null)
    $messages.set([])
    $busy.set(false)
  })

  afterEach(cleanup)

  it('shows the active session transcript, not a background session still streaming', () => {
    publishSessionState('runtime-background', createSessionStateFixture('runtime-background', 'background turn', true))
    publishSessionState('runtime-foreground', createSessionStateFixture('runtime-foreground', 'foreground turn', false))

    $activeSessionId.set('runtime-foreground')

    expect(PRIMARY_SESSION_VIEW.$messages.get()).toEqual([createTestMessage('runtime-foreground-msg', 'foreground turn')])
    expect(PRIMARY_SESSION_VIEW.$busy.get()).toBe(false)
  })

  it('ignores a background session that keeps streaming after the user switches away', () => {
    publishSessionState('runtime-a', createSessionStateFixture('runtime-a', 'session A turn', true))
    $activeSessionId.set('runtime-b')
    publishSessionState('runtime-b', createSessionStateFixture('runtime-b', 'session B turn', false))

    publishSessionState('runtime-a', {
      ...createSessionStateFixture('runtime-a', 'session A turn', true),
      messages: [createTestMessage('runtime-a-msg', 'session A turn'), createTestMessage('runtime-a-late', 'late delta')]
    })

    expect(PRIMARY_SESSION_VIEW.$messages.get()).toEqual([createTestMessage('runtime-b-msg', 'session B turn')])
    expect(PRIMARY_SESSION_VIEW.$lastVisibleIsUser.get()).toBe(false)
    expect(PRIMARY_SESSION_VIEW.$busy.get()).toBe(false)
  })

  it('falls back to the draft atoms while the chat has no runtime session yet', () => {
    $messages.set([createTestMessage('draft-msg', 'unsent draft')])
    $busy.set(true)

    expect(PRIMARY_SESSION_VIEW.$runtimeId.get()).toBeNull()
    expect(PRIMARY_SESSION_VIEW.$messages.get()).toEqual([createTestMessage('draft-msg', 'unsent draft')])
    expect(PRIMARY_SESSION_VIEW.$busy.get()).toBe(true)
    expect(PRIMARY_SESSION_VIEW.$messagesEmpty.get()).toBe(false)
  })

  it('does not mark B busy when A is still running and B has no slice yet', () => {
    publishSessionState('runtime-a', createSessionStateFixture('runtime-a', 'session A turn', true))
    $busy.set(true)
    $activeSessionId.set(null)
    $selectedStoredSessionId.set('stored-runtime-b')

    expect(PRIMARY_SESSION_VIEW.$busy.get()).toBe(false)
  })

  it('returns to the draft atoms when the active session state is dropped', () => {
    publishSessionState('runtime-a', createSessionStateFixture('runtime-a', 'session A turn', true))
    $activeSessionId.set('runtime-a')

    expect(PRIMARY_SESSION_VIEW.$messages.get()).toEqual([createTestMessage('runtime-a-msg', 'session A turn')])

    dropSessionState('runtime-a')

    expect(PRIMARY_SESSION_VIEW.$messages.get()).toEqual([])
    expect(PRIMARY_SESSION_VIEW.$messagesEmpty.get()).toBe(true)
  })
})
