import { act, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { type MessageStreamHarness, renderMessageStream } from './test-harness'
import { STREAM_DELTA_FLUSH_MS } from './utils'

const TARGET_STREAM_SID = 'stream-session'

let harness: MessageStreamHarness

describe('Session Message Stream: delta delivery and frame decoupling', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('delivers stream text deltas even when requestAnimationFrame is blocked', async () => {
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1)
    vi.useFakeTimers()

    harness = renderMessageStream(TARGET_STREAM_SID)
    await act(async () => {
      await Promise.resolve()
    })

    act(() =>
      harness.handleEvent({
        payload: { text: 'first ' },
        session_id: TARGET_STREAM_SID,
        type: 'message.delta'
      })
    )

    await act(async () => {
      await vi.advanceTimersByTimeAsync(STREAM_DELTA_FLUSH_MS)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(STREAM_DELTA_FLUSH_MS * 2)
    })

    act(() =>
      harness.handleEvent({
        payload: { text: 'and the rest' },
        session_id: TARGET_STREAM_SID,
        type: 'message.delta'
      })
    )

    await act(async () => {
      await vi.advanceTimersByTimeAsync(STREAM_DELTA_FLUSH_MS)
    })

    expect(harness.state()?.messages.at(-1)?.parts).toMatchObject([{ type: 'text', text: 'first and the rest' }])
    expect(rafSpy).toHaveBeenCalled()
  })
})
