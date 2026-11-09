import { act, render } from '@testing-library/react'
import { type ReactNode, useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stubResizeObserver } from '@/test/jsdom'
import { useHudTranscriptBand } from './transcript-band'

function TestHarness({
  children,
  withViewport
}: {
  children?: ReactNode
  withViewport: boolean
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  useHudTranscriptBand(containerRef)

  return (
    <div ref={containerRef}>
      <div data-slot="composer-dock" />
      {withViewport && (
        <div data-slot="aui_thread-viewport">
          <div data-slot="aui_thread-content">{children ?? <div>row</div>}</div>
        </div>
      )}
    </div>
  )
}

function extractBandHeight(container: HTMLElement): number {
  const rootNode = container.firstElementChild as HTMLElement
  return Number.parseFloat(rootNode.style.getPropertyValue('--hud-band-height') || '0')
}

function installMockElementMeasurements() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement
  ) {
    if (this.dataset.slot === 'composer-dock') {
      return { bottom: 768, height: 58, top: 710 } as DOMRect
    }
    return { bottom: 172, height: 72, top: 100 } as DOMRect
  })
}

beforeEach(() => {
  stubResizeObserver()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useHudTranscriptBand measurement lifecycle', () => {
  it('terminates poll loop once viewport DOM node resolves', () => {
    const layoutSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    const { rerender } = render(<TestHarness withViewport={false} />)
    const initialCallCount = layoutSpy.mock.calls.length

    act(() => vi.advanceTimersByTime(500))
    act(() => vi.advanceTimersByTime(500))
    const waitingCallCount = layoutSpy.mock.calls.length

    expect(waitingCallCount).toBeGreaterThan(initialCallCount)

    rerender(<TestHarness withViewport />)
    act(() => vi.advanceTimersByTime(500))
    const resolvedCallCount = layoutSpy.mock.calls.length

    expect(resolvedCallCount).toBeGreaterThan(waitingCallCount)

    act(() => vi.advanceTimersByTime(10_000))
    const subsequentCallCount = layoutSpy.mock.calls.length

    expect(subsequentCallCount).toBe(resolvedCallCount)
  })

  it('incorporates elements carrying aui_message-group into vertical transcript bounds', () => {
    installMockElementMeasurements()

    const { container } = render(
      <TestHarness withViewport>
        <div data-slot="aui_message-group">turn</div>
      </TestHarness>
    )

    expect(extractBandHeight(container)).toBeGreaterThan(0)
  })

  it('ignores auxiliary clearance and resumption spacers during height calculation', () => {
    installMockElementMeasurements()

    const { container } = render(
      <TestHarness withViewport>
        <div data-slot="aui_background-resume">resume</div>
        <div data-slot="aui_composer-clearance" />
      </TestHarness>
    )

    expect(extractBandHeight(container)).toBe(0)
  })
})
