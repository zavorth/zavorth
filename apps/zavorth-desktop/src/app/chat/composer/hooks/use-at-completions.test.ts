/**
 * Test suite: UseAtCompletions
 * Sovereign Zavorth Desktop Verification Contract
 */
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { queryClient } from '@/lib/query-client'

import { useAtCompletions } from './use-at-completions'

function gatewayStub(latencyMs = 40) {
  const calls: string[] = []

  const gateway = {
    request: vi.fn(async (_method: string, params: { word: string }) => {
      calls.push(params.word)
      await new Promise(r => setTimeout(r, latencyMs))

      return { items: [{ text: `@folder:${params.word.slice(1)}x/`, display: 'x/', meta: 'dir' }] }
    })
  }

  return { calls, gateway }
}

function setup(latencyMs = 40) {
  const { calls, gateway } = gatewayStub(latencyMs)

  const { result } = renderHook(() => useAtCompletions({ gateway: gateway as never, sessionId: 's1', cwd: '/repo' }))

  return { calls, result }
}

async function type(
  result: { current: { adapter: { search?: (q: string) => unknown } } },
  queries: string[],
  gapMs: number
) {
  for (const q of queries) {
    act(() => {
      result.current.adapter.search?.(q)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(gapMs)
    })
  }
}

describe('PERF: @ path completions are cached and skip the debounce', () => {
  it('serves a repeated query with no round trip and no spinner', async () => {
    vi.useFakeTimers()
    queryClient.clear()

    const { calls, result } = setup()

    await type(result, ['apps/'], 0)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })

    const afterFirst = calls.length

    expect(afterFirst).toBe(1)

    await type(result, ['apps/desktop/', 'apps/', 'apps/desktop/', 'apps/'], 0)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })

    expect(calls.length).toBe(2)
    expect(result.current.loading).toBe(false)

    vi.useRealTimers()
  })

  it('a cached query paints without waiting out the debounce', async () => {
    vi.useFakeTimers()
    queryClient.clear()

    const { calls, result } = setup()

    await type(result, ['apps/'], 0)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })

    expect(calls.length).toBe(1)

    act(() => {
      result.current.adapter.search?.('apps/')
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })

    expect(result.current.loading).toBe(false)
    expect(calls.length).toBe(1)

    vi.useRealTimers()
  })
})
