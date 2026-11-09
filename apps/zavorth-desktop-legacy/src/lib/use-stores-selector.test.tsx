import { render, screen } from '@testing-library/react'
import { atom } from 'nanostores'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useStoresSelector } from './use-session-slice'

describe('useStoresSelector Composite Reactive Selector', () => {
  it('triggers update whenever any tracked store emits changes', () => {
    const storeLeft = atom(0)
    const storeRight = atom(0)

    function TestComponent() {
      const sum = useStoresSelector([storeLeft, storeRight], () => storeLeft.get() + storeRight.get())
      return <span data-testid="total-indicator">{sum}</span>
    }

    render(<TestComponent />)
    expect(screen.getByTestId('total-indicator').textContent).toBe('0')

    act(() => storeLeft.set(2))
    expect(screen.getByTestId('total-indicator').textContent).toBe('2')

    act(() => storeRight.set(5))
    expect(screen.getByTestId('total-indicator').textContent).toBe('7')
  })

  it('suppresses component re-renders when derived scalar outcome remains identical', () => {
    const numericAtom = atom(1)
    const renderSpy = vi.fn()

    function ParityComponent() {
      const isEven = useStoresSelector([numericAtom], () => numericAtom.get() % 2 === 0)
      renderSpy()
      return <span data-testid="parity-indicator">{String(isEven)}</span>
    }

    render(<ParityComponent />)
    const baselineCallCount = renderSpy.mock.calls.length

    // 1 -> 3: store changed but parity outcome remains false
    act(() => numericAtom.set(3))
    expect(renderSpy.mock.calls.length).toBe(baselineCallCount)

    // 3 -> 4: parity flips to true, should re-render
    act(() => numericAtom.set(4))
    expect(renderSpy.mock.calls.length).toBeGreaterThan(baselineCallCount)
    expect(screen.getByTestId('parity-indicator').textContent).toBe('true')
  })

  it('avoids re-subscribing when parent re-renders with fresh array literals', () => {
    const testAtom = atom(0)
    const listenSpy = vi.spyOn(testAtom, 'listen')

    function Wrapper({ prefix }: { prefix: string }) {
      const value = useStoresSelector([testAtom], () => testAtom.get())
      return (
        <span data-testid="rendered-value">
          {prefix}:{value}
        </span>
      )
    }

    const { rerender } = render(<Wrapper prefix="init" />)
    const registeredCount = listenSpy.mock.calls.length

    rerender(<Wrapper prefix="update-1" />)
    rerender(<Wrapper prefix="update-2" />)

    expect(listenSpy.mock.calls.length).toBe(registeredCount)
  })

  it('unsubscribes listeners cleanly on unmount', () => {
    const atomA = atom(0)
    const atomB = atom(0)

    function MountTest() {
      return <div>{useStoresSelector([atomA, atomB], () => atomA.get() + atomB.get())}</div>
    }

    const renderedView = render(<MountTest />)

    expect(atomA.lc).toBeGreaterThan(0)
    expect(atomB.lc).toBeGreaterThan(0)

    renderedView.unmount()

    expect(atomA.lc).toBe(0)
    expect(atomB.lc).toBe(0)
  })
})
