// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useProfileSwitchLatch } from './use-profile-switch-latch'

describe('useProfileSwitchLatch coordination', () => {
  it('holds pending state until query timestamp advances past armed timestamp', () => {
    const { rerender, result } = renderHook(useProfileSwitchLatch, {
      initialProps: { dataUpdatedAt: 1 }
    })

    expect(result.current.pending).toBe(false)

    act(() => {
      result.current.arm()
    })

    rerender({ dataUpdatedAt: 1 })
    expect(result.current.pending).toBe(true)

    rerender({ dataUpdatedAt: 2 })
    expect(result.current.pending).toBe(false)
  })

  it('unlatches pending state when subsequent error timestamp updates', () => {
    const { rerender, result } = renderHook(useProfileSwitchLatch, {
      initialProps: { dataUpdatedAt: 1, errorUpdatedAt: 0 }
    })

    act(() => {
      result.current.arm()
    })

    rerender({ dataUpdatedAt: 1, errorUpdatedAt: 0 })
    expect(result.current.pending).toBe(true)

    rerender({ dataUpdatedAt: 1, errorUpdatedAt: 5 })
    expect(result.current.pending).toBe(false)
  })
})
