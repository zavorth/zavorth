import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __resetElapsedTimerRegistryForTests,
  useElapsedSeconds,
  useMeasuredDuration
} from './activity-timer'

function TestElapsedDisplay({
  active,
  since,
  timerKey
}: {
  active: boolean
  since?: number
  timerKey?: string
}) {
  const seconds = useElapsedSeconds(active, timerKey, since)
  return <span data-testid="elapsed">{seconds}</span>
}

function TestDurationDisplay({
  active,
  timerKey
}: {
  active: boolean
  timerKey: string
}) {
  const duration = useMeasuredDuration(active, timerKey)
  return <span data-testid="measured">{duration === null ? 'unknown' : duration}</span>
}

describe('useElapsedSeconds hook lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    __resetElapsedTimerRegistryForTests()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    __resetElapsedTimerRegistryForTests()
  })

  it('preserves accumulated elapsed seconds across component unmount and remount', () => {
    const handle = render(<TestElapsedDisplay active timerKey="tool:abc" />)

    act(() => {
      vi.advanceTimersByTime(5_000)
    })

    expect(screen.getByTestId('elapsed').textContent).toBe('5')

    handle.unmount()

    act(() => {
      vi.advanceTimersByTime(3_000)
    })

    render(<TestElapsedDisplay active timerKey="tool:abc" />)
    expect(screen.getByTestId('elapsed').textContent).toBe('8')
  })

  it('measures duration from explicit timestamp origin when provided', () => {
    const baseEpoch = Date.now()

    act(() => {
      vi.advanceTimersByTime(30_000)
    })

    render(<TestElapsedDisplay active since={baseEpoch + 28_000} />)
    expect(screen.getByTestId('elapsed').textContent).toBe('2')
  })

  it('updates baseline anchor dynamically when epoch argument shifts', () => {
    const { rerender } = render(<TestElapsedDisplay active since={Date.now()} />)

    act(() => {
      vi.advanceTimersByTime(10_000)
    })

    expect(screen.getByTestId('elapsed').textContent).toBe('10')

    rerender(<TestElapsedDisplay active since={Date.now()} />)
    expect(screen.getByTestId('elapsed').textContent).toBe('0')
  })

  it('suspends tick updates during blur and synchronizes accurately upon window focus', () => {
    render(<TestElapsedDisplay active timerKey="tool:background" />)
    vi.mocked(document.hasFocus).mockReturnValue(false)
    window.dispatchEvent(new Event('blur'))

    act(() => {
      vi.advanceTimersByTime(5_000)
    })
    expect(screen.getByTestId('elapsed').textContent).toBe('0')

    vi.mocked(document.hasFocus).mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(screen.getByTestId('elapsed').textContent).toBe('5')
  })
})

describe('useMeasuredDuration hook persistence', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    __resetElapsedTimerRegistryForTests()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    __resetElapsedTimerRegistryForTests()
  })

  it('reports null while target task remains active and unfinalized', () => {
    render(<TestDurationDisplay active timerKey="reasoning:m1:0" />)

    act(() => {
      vi.advanceTimersByTime(4_000)
    })

    expect(screen.getByTestId('measured').textContent).toBe('unknown')
  })

  it('persists and locks final duration once operation completes', () => {
    const { rerender } = render(<TestDurationDisplay active timerKey="reasoning:m1:0" />)

    act(() => {
      vi.advanceTimersByTime(4_000)
    })

    rerender(<TestDurationDisplay active={false} timerKey="reasoning:m1:0" />)
    expect(screen.getByTestId('measured').textContent).toBe('4')

    act(() => {
      vi.advanceTimersByTime(9_000)
    })

    expect(screen.getByTestId('measured').textContent).toBe('4')
  })

  it('retrieves recorded final duration when component mounts retrospectively', () => {
    const initialInstance = render(<TestDurationDisplay active timerKey="reasoning:m1:0" />)

    act(() => {
      vi.advanceTimersByTime(6_000)
    })

    initialInstance.rerender(<TestDurationDisplay active={false} timerKey="reasoning:m1:0" />)
    initialInstance.unmount()

    render(<TestDurationDisplay active={false} timerKey="reasoning:m1:0" />)
    expect(screen.getByTestId('measured').textContent).toBe('6')
  })

  it('maintains distinct timing records across distinct key instances', () => {
    const firstInstance = render(<TestDurationDisplay active timerKey="reasoning:m1:0" />)

    act(() => {
      vi.advanceTimersByTime(3_000)
    })

    firstInstance.rerender(<TestDurationDisplay active={false} timerKey="reasoning:m1:0" />)
    firstInstance.unmount()

    const secondInstance = render(<TestDurationDisplay active timerKey="reasoning:m1:7" />)

    act(() => {
      vi.advanceTimersByTime(2_000)
    })

    secondInstance.rerender(<TestDurationDisplay active={false} timerKey="reasoning:m1:7" />)
    expect(screen.getByTestId('measured').textContent).toBe('2')
  })

  it('computes exact duration accurately even if tick intervals were paused during blur', () => {
    const component = render(<TestDurationDisplay active timerKey="reasoning:background" />)
    vi.mocked(document.hasFocus).mockReturnValue(false)
    window.dispatchEvent(new Event('blur'))

    act(() => {
      vi.advanceTimersByTime(5_000)
    })
    component.rerender(<TestDurationDisplay active={false} timerKey="reasoning:background" />)

    expect(screen.getByTestId('measured').textContent).toBe('5')
  })
})
