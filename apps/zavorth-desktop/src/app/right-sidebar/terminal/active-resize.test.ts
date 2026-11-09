import { afterEach, describe, expect, it, vi } from 'vitest'
import { observeActiveTerminalResize } from './active-resize'

afterEach(() => {
  vi.unstubAllGlobals()
})

function createMockAnimationFrameHarness() {
  let frameCounter = 1
  const scheduledFrames = new Map<number, FrameRequestCallback>()

  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    const nextFrameId = frameCounter++
    scheduledFrames.set(nextFrameId, callback)
    return nextFrameId
  })

  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    scheduledFrames.delete(id)
  })

  return {
    flushAll() {
      const pendingCallbacks = Array.from(scheduledFrames.entries())
      scheduledFrames.clear()
      pendingCallbacks.forEach(([, cb]) => cb(0))
    },
    count: () => scheduledFrames.size
  }
}

describe('observeActiveTerminalResize coordinator', () => {
  it('triggers initial fit on activation and batches subsequent resize notifications', () => {
    const animationHarness = createMockAnimationFrameHarness()
    const observerReference = { current: null as ResizeObserverCallback | null }
    const mockDisconnect = vi.fn()

    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          observerReference.current = callback
        }
        disconnect = mockDisconnect
        observe = vi.fn((target: Element) => {
          observerReference.current?.([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver)
        })
        unobserve = vi.fn()
      } as unknown as typeof ResizeObserver
    )

    const onFit = vi.fn()
    const onActivate = vi.fn()
    const hostElement = document.createElement('div')
    const cleanup = observeActiveTerminalResize(hostElement, { onActivate, onFit })

    expect(animationHarness.count()).toBe(1)
    animationHarness.flushAll()
    expect(onFit).toHaveBeenCalledTimes(1)
    expect(onActivate).toHaveBeenCalledTimes(1)

    observerReference.current?.([], {} as ResizeObserver)
    observerReference.current?.([], {} as ResizeObserver)
    observerReference.current?.([], {} as ResizeObserver)
    expect(animationHarness.count()).toBe(1)
    animationHarness.flushAll()
    expect(onFit).toHaveBeenCalledTimes(2)

    cleanup()
    expect(mockDisconnect).toHaveBeenCalledTimes(1)
  })

  it('cancels pending activation without firing fit when unmounted before first frame', () => {
    const animationHarness = createMockAnimationFrameHarness()

    vi.stubGlobal(
      'ResizeObserver',
      class {
        disconnect = vi.fn()
        observe = vi.fn()
        unobserve = vi.fn()
      } as unknown as typeof ResizeObserver
    )

    const onFit = vi.fn()
    const cleanup = observeActiveTerminalResize(document.createElement('div'), {
      onActivate: vi.fn(),
      onFit
    })

    cleanup()
    animationHarness.flushAll()
    expect(onFit).not.toHaveBeenCalled()
  })

  it('absorbs initial asynchronous resize notification arriving after activation rAF', () => {
    const animationHarness = createMockAnimationFrameHarness()
    const observerReference = { current: null as ResizeObserverCallback | null }

    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          observerReference.current = callback
        }
        disconnect = vi.fn()
        observe = vi.fn()
        unobserve = vi.fn()
      } as unknown as typeof ResizeObserver
    )

    const onFit = vi.fn()
    observeActiveTerminalResize(document.createElement('div'), { onActivate: vi.fn(), onFit })

    animationHarness.flushAll()
    expect(onFit).toHaveBeenCalledTimes(1)

    observerReference.current?.([], {} as ResizeObserver)
    expect(animationHarness.count()).toBe(0)

    observerReference.current?.([], {} as ResizeObserver)
    expect(animationHarness.count()).toBe(1)
    animationHarness.flushAll()
    expect(onFit).toHaveBeenCalledTimes(2)
  })

  it('skips activation fit when fitOnActivate is set to false', () => {
    const animationHarness = createMockAnimationFrameHarness()

    vi.stubGlobal(
      'ResizeObserver',
      class {
        disconnect = vi.fn()
        observe = vi.fn()
        unobserve = vi.fn()
      } as unknown as typeof ResizeObserver
    )

    const onActivate = vi.fn()
    const onFit = vi.fn()

    observeActiveTerminalResize(document.createElement('div'), {
      fitOnActivate: false,
      onActivate,
      onFit
    })

    animationHarness.flushAll()
    expect(onActivate).toHaveBeenCalledOnce()
    expect(onFit).not.toHaveBeenCalled()
  })
})
