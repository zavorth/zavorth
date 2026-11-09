import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { middleClickHandlers } from './middle-click'

afterEach(cleanup)

function dispatchMiddleClick(element: Element, upElement: Element = element) {
  fireEvent.mouseDown(element, { button: 1 })
  fireEvent.pointerDown(element, { button: 1 })
  fireEvent.pointerUp(upElement, { button: 1 })
}

function TargetButton({ onAction, label = 'target' }: { onAction?: () => void; label?: string }) {
  return (
    <button {...middleClickHandlers(onAction)} id={label} type="button">
      {label}
    </button>
  )
}

describe('middleClickHandlers Gesture Controller', () => {
  it('dispatches action through pointer sequence without needing auxclick', () => {
    const actionSpy = vi.fn()
    render(<TargetButton label="target" onAction={actionSpy} />)

    dispatchMiddleClick(screen.getByText('target'))
    expect(actionSpy).toHaveBeenCalledTimes(1)
  })

  it('prevents default mousedown to stop autoscroll widget appearance', () => {
    render(<TargetButton label="target" onAction={vi.fn()} />)

    const isAllowed = fireEvent.mouseDown(screen.getByText('target'), { button: 1 })
    expect(isAllowed).toBe(false)
  })

  it('prevents mousedown even when action is undefined to protect container', () => {
    render(<TargetButton label="target" />)

    expect(fireEvent.mouseDown(screen.getByText('target'), { button: 1 })).toBe(false)
  })

  it('ignores left and right mouse button clicks', () => {
    const actionSpy = vi.fn()
    render(<TargetButton label="target" onAction={actionSpy} />)

    const targetEl = screen.getByText('target')
    fireEvent.pointerDown(targetEl, { button: 0 })
    fireEvent.pointerUp(targetEl, { button: 0 })
    fireEvent.pointerDown(targetEl, { button: 2 })
    fireEvent.pointerUp(targetEl, { button: 2 })

    expect(actionSpy).not.toHaveBeenCalled()
  })

  it('suppresses action when pointer release occurs over an unrelated target', () => {
    const pressSpy = vi.fn()
    const releaseSpy = vi.fn()
    render(
      <>
        <TargetButton label="pressed" onAction={pressSpy} />
        <TargetButton label="released" onAction={releaseSpy} />
      </>
    )

    dispatchMiddleClick(screen.getByText('pressed'), screen.getByText('released'))
    expect(pressSpy).not.toHaveBeenCalled()
    expect(releaseSpy).not.toHaveBeenCalled()
  })

  it('does not cross-arm unrelated items when previous press had no handler', () => {
    const actionSpy = vi.fn()
    render(
      <>
        <TargetButton label="inert" />
        <TargetButton label="live" onAction={actionSpy} />
      </>
    )

    dispatchMiddleClick(screen.getByText('inert'), screen.getByText('live'))
    expect(actionSpy).not.toHaveBeenCalled()
  })
})
