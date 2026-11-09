import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { PanelRowMenu } from './panel'

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.releasePointerCapture ??= () => undefined
  Element.prototype.setPointerCapture ??= () => undefined
  HTMLElement.prototype.scrollIntoView ??= () => undefined
})

describe('PanelRowMenu dropdown interactions', () => {
  afterEach(() => {
    cleanup()
  })

  it('triggers action selection callback from contextual menu without tooltip clutter', async () => {
    const handleActionSelect = vi.fn()

    render(<PanelRowMenu items={[{ label: 'Rename', onSelect: handleActionSelect }]} />)

    const menuTrigger = screen.getByRole('button', { name: 'Actions' })
    expect(menuTrigger.closest('[data-slot="tooltip-trigger"]')).toBeNull()

    fireEvent.pointerDown(menuTrigger, { button: 0, ctrlKey: false, pointerType: 'mouse' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }))

    expect(handleActionSelect).toHaveBeenCalledOnce()
  })
})
