import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { queryClient } from '@/lib/query-client'

import { useAtCompletions } from './use-at-completions'

function createGatewayHarness(latencyMs = 40) {
  const recordedCalls: string[] = []

  const mockGateway = {
    request: vi.fn(async (_method: string, params: { word: string }) => {
      recordedCalls.push(params.word)
      await new Promise(r => setTimeout(r, latencyMs))

      return { items: [{ text: `@folder:${params.word.slice(1)}x/`, display: 'x/', meta: 'dir' }] }
    })
  }

  return { calls: recordedCalls, gateway: mockGateway }
}

function setupHookTest(latencyMs = 40) {
  const { calls, gateway } = createGatewayHarness(latencyMs)
  const { result } = renderHook(() => useAtCompletions({ gateway: gateway as never, sessionId: 's1', cwd: '/repo' }))

  return { calls, result }
}

async function simulateTypeSequence(
  result: { current: { adapter: { search?: (q: string) => unknown } } },
  queries: string[],
  gapMs: number
) {
  for (const query of queries) {
    act(() => {
      result.current.adapter.search?.(query)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(gapMs)
    })
  }
}

describe('Composer @ Path Completions Cache and Debounce', () => {
  it('serves a repeated query with no round trip and no spinner', async () => {
    vi.useFakeTimers()
    queryClient.clear()

    const { calls, result } = setupHookTest()

    await simulateTypeSequence(result, ['apps/'], 0)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })

    expect(calls.length).toBe(1)

    await simulateTypeSequence(result, ['apps/zavorth-desktop/', 'apps/', 'apps/zavorth-desktop/', 'apps/'], 0)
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

    const { calls, result } = setupHookTest()

    await simulateTypeSequence(result, ['apps/'], 0)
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
    vi.useRealTimers()
  })
})
