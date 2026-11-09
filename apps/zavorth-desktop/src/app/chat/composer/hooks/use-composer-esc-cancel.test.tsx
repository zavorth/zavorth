import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useComposerEscCancel } from './use-composer-esc-cancel'

function TestComponentHarness({ busy, onCancel }: { busy: boolean; onCancel: () => void }) {
  useComposerEscCancel({ awaitingInput: false, busy, onCancel, target: 'main' })
  return null
}

describe('useComposerEscCancel Hook', () => {
  afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
  })

  it('triggers cancellation callback upon pressing Escape when composer is busy with chat focus', () => {
    const cancelCallback = vi.fn()
    render(<TestComponentHarness busy onCancel={cancelCallback} />)

    fireEvent.keyDown(window, { key: 'Escape' })

    expect(cancelCallback).toHaveBeenCalledTimes(1)
  })

  it('avoids cancellation when turn processing is currently idle', () => {
    const cancelCallback = vi.fn()
    render(<TestComponentHarness busy={false} onCancel={cancelCallback} />)

    fireEvent.keyDown(window, { key: 'Escape' })

    expect(cancelCallback).not.toHaveBeenCalled()
  })

  it('suppresses Escape cancellation when an active modal overlay surface covers the chat region', () => {
    const cancelCallback = vi.fn()
    render(<TestComponentHarness busy onCancel={cancelCallback} />)

    const overlaySurfaceNode = document.createElement('div')
    overlaySurfaceNode.setAttribute('data-overlay-surface', '')
    document.body.appendChild(overlaySurfaceNode)

    fireEvent.keyDown(window, { key: 'Escape' })

    expect(cancelCallback).not.toHaveBeenCalled()
  })
})
