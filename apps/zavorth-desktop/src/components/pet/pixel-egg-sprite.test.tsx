import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PixelEggSprite } from './pixel-egg-sprite'

let mountedRoot: Root | null = null
let mountTargetNode: HTMLDivElement | null = null

function mountEggSprite(mode: 'bounce' | 'hatch', onDone?: () => void) {
  mountTargetNode = document.createElement('div')
  document.body.append(mountTargetNode)
  mountedRoot = createRoot(mountTargetNode)

  act(() => {
    mountedRoot?.render(<PixelEggSprite mode={mode} onDone={onDone} size={32} />)
  })
}

function unmountEggSprite() {
  if (mountedRoot) {
    act(() => {
      mountedRoot?.unmount()
    })
  }

  mountTargetNode?.remove()
  mountedRoot = null
  mountTargetNode = null
}

interface FrameMockHarness {
  pending: () => number
  request: ReturnType<typeof vi.fn>
  runNext: (timestamp: number) => void
}

function createFrameSchedulerMock(startingId = 1): FrameMockHarness {
  let sequenceId = startingId
  const scheduledCallbacks = new Map<number, FrameRequestCallback>()

  const requestMock = vi.fn((callback: FrameRequestCallback) => {
    const handle = sequenceId++
    scheduledCallbacks.set(handle, callback)
    return handle
  })

  const cancelMock = vi.fn((id: number) => {
    scheduledCallbacks.delete(id)
  })

  Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, value: requestMock })
  Object.defineProperty(window, 'cancelAnimationFrame', { configurable: true, value: cancelMock })

  return {
    pending: () => scheduledCallbacks.size,
    request: requestMock,
    runNext: (timestamp: number) => {
      const entry = scheduledCallbacks.entries().next().value
      if (!entry) {
        throw new Error('No pending animation frame request in mock scheduler')
      }
      const [id, callback] = entry
      scheduledCallbacks.delete(id)
      callback(timestamp)
    }
  }
}

describe('PixelEggSprite Animation Lifecycle', () => {
  beforeEach(() => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0)
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 1 })

    vi.stubGlobal(
      'Image',
      class {
        complete = true
        onerror: (() => undefined) | null = null
        onload: (() => undefined) | null = null

        set src(_value: string) {
          queueMicrotask(() => this.onload?.())
        }
      } as unknown as typeof Image
    )

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(32 * 32 * 4) })),
      imageSmoothingEnabled: false,
      putImageData: vi.fn()
    } as unknown as CanvasRenderingContext2D)
  })

  afterEach(() => {
    unmountEggSprite()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('sleeps during the long bounce rest instead of chaining RAFs', async () => {
    const harness = createFrameSchedulerMock()

    mountEggSprite('bounce')
    await act(async () => undefined)

    act(() => {
      harness.runNext(0)
    })

    expect(harness.pending()).toBe(0)
    expect(vi.getTimerCount()).toBe(1)

    act(() => {
      vi.advanceTimersByTime(650)
    })

    expect(harness.pending()).toBe(1)

    unmountEggSprite()
    expect(harness.pending()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stops scheduling frames after the final hatch frame', async () => {
    const harness = createFrameSchedulerMock()
    const onDone = vi.fn()

    mountEggSprite('hatch', onDone)
    await act(async () => undefined)

    act(() => {
      harness.runNext(0)
    })

    for (const timeOffset of [190, 380, 570, 760, 950]) {
      act(() => {
        vi.advanceTimersByTime(162)
      })

      act(() => {
        harness.runNext(timeOffset)
      })
    }

    expect(onDone).toHaveBeenCalledTimes(1)
    expect(harness.pending()).toBe(0)
  })

  it('cancels a pending animation frame even when the browser assigns ID zero', async () => {
    const harness = createFrameSchedulerMock(0)

    mountEggSprite('bounce')
    await act(async () => undefined)

    expect(harness.pending()).toBe(1)
    unmountEggSprite()
    expect(harness.pending()).toBe(0)
  })
})
