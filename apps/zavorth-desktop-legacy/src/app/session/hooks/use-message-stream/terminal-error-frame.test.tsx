import { act, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ClientSessionState } from '@/app/types'
import { chatMessageText } from '@/lib/chat-messages'

import { type MessageStreamHarness, renderMessageStream } from './test-harness'

const SESSION_TEST_ID = 'session-1'

let harness: MessageStreamHarness

function mountStream(): void {
  harness = renderMessageStream(SESSION_TEST_ID)
}

const sendStartEvent = () => act(() => harness.handleEvent({ payload: {}, session_id: SESSION_TEST_ID, type: 'message.start' }))

const sendDeltaEvent = (text: string) =>
  act(() => harness.handleEvent({ payload: { text }, session_id: SESSION_TEST_ID, type: 'message.delta' }))

const sendErrorCompleteEvent = (payload: Record<string, unknown>) =>
  act(() =>
    harness.handleEvent({
      payload: { status: 'error', ...payload },
      session_id: SESSION_TEST_ID,
      type: 'message.complete'
    })
  )

function getSessionState(): ClientSessionState {
  return harness.state()
}

function findLastAssistantMessage() {
  return [...getSessionState().messages].reverse().find(m => m.role === 'assistant' && !m.hidden)
}

describe('Session Message Stream: terminal error frames', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('marks assistant turn failed using structured error field', async () => {
    mountStream()
    await sendStartEvent()
    await sendDeltaEvent('…')

    await sendErrorCompleteEvent({ text: 'Error: invalid model slug', error: 'invalid model slug', recoverable: true })

    const lastMessage = findLastAssistantMessage()
    expect(lastMessage?.error).toBe('invalid model slug')
    expect(getSessionState().busy).toBe(false)
    expect(getSessionState().awaitingResponse).toBe(false)
  })

  it('preserves partial stream text across connection interruption', async () => {
    mountStream()
    await sendStartEvent()
    await sendDeltaEvent('half an ans')

    await sendErrorCompleteEvent({
      error: 'connection reset mid-stream',
      partial: true,
      recoverable: true,
      text: 'half an ans'
    })

    const lastMessage = findLastAssistantMessage()
    expect(lastMessage?.error).toBe('connection reset mid-stream')
    expect(chatMessageText(lastMessage!)).toBe('half an ans')
    expect(lastMessage?.pending).toBe(false)
  })

  it('falls back to payload text when explicit error string is omitted', async () => {
    mountStream()
    await sendStartEvent()
    await sendDeltaEvent('…')

    await sendErrorCompleteEvent({ text: 'Error: something broke' })

    const lastMessage = findLastAssistantMessage()
    expect(lastMessage?.error).toBe('Error: something broke')
  })

  it('attaches valid error_surface descriptor to failed message', async () => {
    mountStream()
    await sendStartEvent()
    await sendDeltaEvent('…')

    await sendErrorCompleteEvent({
      error: 'rate limited',
      error_surface: { code: 'rate_limit', layer: 'provider', retryable: true },
      recoverable: true,
      text: 'Error: rate limited'
    })

    const lastMessage = findLastAssistantMessage()
    expect(lastMessage?.error).toBe('rate limited')
    expect(lastMessage?.errorSurface).toEqual({ code: 'rate_limit', layer: 'provider', retryable: true })
  })

  it('discards malformed error_surface definitions from legacy backends', async () => {
    mountStream()
    await sendStartEvent()
    await sendDeltaEvent('…')

    await sendErrorCompleteEvent({
      error: 'kaput',
      error_surface: { code: 42, layer: 'not-a-layer' },
      recoverable: true,
      text: 'Error: kaput'
    })

    const lastMessage = findLastAssistantMessage()
    expect(lastMessage?.error).toBe('kaput')
    expect(lastMessage?.errorSurface).toBeUndefined()
  })
})
