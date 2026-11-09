import { describe, expect, it } from 'vitest'

import type { ChatMessage } from '@/lib/chat-messages'

import { reconcileResumeMessages } from './utils'

const createUserMessage = (id: string, text: string): ChatMessage => ({
  id,
  parts: [{ type: 'text', text }],
  role: 'user'
})

describe('Session Actions: reconcileResumeMessages structural persistence', () => {
  it('preserves cached tool-call and reasoning parts when authoritative row is flat text', () => {
    const cachedState: ChatMessage[] = [
      createUserMessage('u1', 'read the config'),
      {
        id: 'a1',
        parts: [
          { type: 'reasoning', text: 'I should read the file first.' },
          { type: 'tool-call', toolCallId: 'call-1', toolName: 'read_file', result: 'contents' },
          { type: 'text', text: 'Reading it now' }
        ],
        role: 'assistant'
      }
    ]

    const authoritativeState: ChatMessage[] = [
      createUserMessage('u1', 'read the config'),
      { id: 'a1', parts: [{ type: 'text', text: 'Reading it now - found the key' }], role: 'assistant' }
    ]

    const [, assistantMessage] = reconcileResumeMessages(authoritativeState, cachedState)

    expect(assistantMessage.parts.filter(p => p.type === 'tool-call')).toHaveLength(1)
    expect(assistantMessage.parts.filter(p => p.type === 'reasoning')).toHaveLength(1)
    expect(assistantMessage.parts.filter(p => p.type === 'text').at(-1)).toMatchObject({
      text: 'Reading it now - found the key'
    })
  })

  it('prevents duplicating tool calls if authoritative row already includes them', () => {
    const cachedState: ChatMessage[] = [
      {
        id: 'a1',
        parts: [{ type: 'tool-call', toolCallId: 'call-1', toolName: 'read_file', result: 'contents' }],
        role: 'assistant'
      }
    ]

    const authoritativeState: ChatMessage[] = [
      {
        id: 'a1',
        parts: [
          { type: 'tool-call', toolCallId: 'call-1', toolName: 'read_file', result: 'contents' },
          { type: 'text', text: 'done' }
        ],
        role: 'assistant'
      }
    ]

    const [assistantMessage] = reconcileResumeMessages(authoritativeState, cachedState)

    expect(assistantMessage.parts.filter(p => p.type === 'tool-call')).toHaveLength(1)
  })

  it('preserves live structure when authoritative dump deviates from strict extension', () => {
    const cachedState: ChatMessage[] = [
      {
        id: 'assistant-stream-1',
        parts: [
          { type: 'reasoning', text: 'thinking about tools' },
          { type: 'tool-call', toolCallId: 'c1', toolName: 'terminal', args: {} },
          { type: 'text', text: 'partial' }
        ],
        pending: true,
        role: 'assistant'
      }
    ]

    const authoritativeState: ChatMessage[] = [
      {
        id: 'assistant-stream-1',
        parts: [{ type: 'text', text: 'thinking about tools\nRan terminal\npartial and more dump' }],
        pending: true,
        role: 'assistant'
      }
    ]

    const [assistantMessage] = reconcileResumeMessages(authoritativeState, cachedState)

    expect(assistantMessage.parts.some(part => part.type === 'reasoning')).toBe(true)
    expect(assistantMessage.parts.some(part => part.type === 'tool-call')).toBe(true)
    expect(assistantMessage.parts.filter(part => part.type === 'text').map(part => ('text' in part ? part.text : ''))).toEqual(
      ['partial']
    )
  })

  it('prevents grafting historical structure across mismatched turn identifiers', () => {
    const cachedState: ChatMessage[] = [
      {
        id: 'old-assistant',
        parts: [
          { type: 'reasoning', text: 'old thinking' },
          { type: 'tool-call', toolCallId: 'old-call', toolName: 'terminal', args: {} },
          { type: 'text', text: 'old answer' }
        ],
        role: 'assistant'
      }
    ]

    const authoritativeState: ChatMessage[] = [
      {
        id: 'assistant-stream-runtime-1',
        parts: [{ type: 'text', text: 'brand new partial' }],
        pending: true,
        role: 'assistant'
      }
    ]

    const [assistantMessage] = reconcileResumeMessages(authoritativeState, cachedState)

    expect(assistantMessage.parts.some(part => part.type === 'reasoning')).toBe(false)
    expect(assistantMessage.parts.some(part => part.type === 'tool-call')).toBe(false)
    expect(assistantMessage.parts).toEqual([{ type: 'text', text: 'brand new partial' }])
  })
})
