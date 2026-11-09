import { describe, expect, it } from 'vitest'

import type { ChatMessage } from '@/lib/chat-messages'
import { RENDER_WEIGHT_CHARS } from '@/lib/render-weight'

import {
  advanceSessionTranscriptWindow,
  type SessionWindowMemo,
  TRANSCRIPT_WINDOW_MIN_MESSAGES
} from './transcript-window'

const generateSyntheticTranscript = (messageCount: number, charactersPerTurn: number): ChatMessage[] =>
  Array.from({ length: messageCount }, (_, index) => ({
    id: `message-${index}`,
    parts: [{ text: 'x'.repeat(charactersPerTurn), type: 'text' }],
    role: 'assistant'
  }))

describe('Session Transcript Window Memo Retention', () => {
  it('preserves cached window state reference without leaking unmanaged memory', () => {
    const sessionCache = new Map<string, SessionWindowMemo>()
    const heavyMessages = generateSyntheticTranscript(80, RENDER_WEIGHT_CHARS * 100)

    const initialWindow = advanceSessionTranscriptWindow(sessionCache, 'session-alpha', heavyMessages)
    const storedMemo = sessionCache.get('session-alpha')

    expect(initialWindow.window.windowed).toBe(true)
    expect(initialWindow.window.messages).not.toBe(heavyMessages)
    expect(storedMemo?.messages).toBe(heavyMessages)

    const warmWindow = advanceSessionTranscriptWindow(sessionCache, 'session-alpha', heavyMessages)

    expect(warmWindow).toBe(initialWindow)
    expect(warmWindow.window.messages).toBe(initialWindow.window.messages)
  })

  it('evicts or bypasses memoization for unwindowed pass-through transcripts', () => {
    const sessionCache = new Map<string, SessionWindowMemo>()
    const messages = generateSyntheticTranscript(
      TRANSCRIPT_WINDOW_MIN_MESSAGES - 1,
      RENDER_WEIGHT_CHARS * 10_000
    )

    const computedState = advanceSessionTranscriptWindow(sessionCache, 'session-short-heavy', messages)

    expect(computedState.window.windowed).toBe(false)
    expect(computedState.window.messages).toBe(messages)
    expect(sessionCache.has('session-short-heavy')).toBe(false)
  })

  it('removes stale window memo entry when increased page budget expands session to pass-through', () => {
    const sessionCache = new Map<string, SessionWindowMemo>()
    const messages = generateSyntheticTranscript(80, RENDER_WEIGHT_CHARS * 20)

    const initialWindow = advanceSessionTranscriptWindow(sessionCache, 'session-expanded', messages)
    expect(initialWindow.window.windowed).toBe(true)
    expect(sessionCache.has('session-expanded')).toBe(true)

    const expandedWindow = advanceSessionTranscriptWindow(
      sessionCache,
      'session-expanded',
      messages,
      100
    )

    expect(expandedWindow.window.windowed).toBe(false)
    expect(expandedWindow.window.messages).toBe(messages)
    expect(sessionCache.has('session-expanded')).toBe(false)
  })
})
