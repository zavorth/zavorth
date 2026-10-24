/**
 * Test suite: Dialog
 * Sovereign Zavorth Desktop Verification Contract
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Dialog, DialogContent, DialogTitle, preventCloseButtonAutoFocus } from './dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select'

afterEach(cleanup)

describe('Select portalled inside a Dialog', () => {
  it('mounts and displays the open dropdown inside the dialog DOM subtree, not document.body', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Test dialog</DialogTitle>
          <Select defaultOpen>
            <SelectTrigger aria-label="picker">
              <SelectValue placeholder="pick" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="a">Option A</SelectItem>
            </SelectContent>
          </Select>
        </DialogContent>
      </Dialog>
    )

    const dialog = screen.getByRole('dialog')
    const option = screen.getByText('Option A')

    expect(dialog.contains(option)).toBe(true)
  })
})

describe('DialogContent close button', () => {
  it('closes the dialog when clicked', () => {
    const onOpenChange = vi.fn()
    render(
      <Dialog onOpenChange={onOpenChange} open>
        <DialogContent>
          <DialogTitle>Test dialog</DialogTitle>
        </DialogContent>
      </Dialog>
    )

    fireEvent.click(screen.getByRole('button', { name: /close/i }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('close button has no tip (X is the label)', () => {
    render(
      <Dialog open>
        <DialogContent onOpenAutoFocus={preventCloseButtonAutoFocus}>
          <DialogTitle>Test dialog</DialogTitle>
        </DialogContent>
      </Dialog>
    )

    const close = screen.getByRole('button', { name: /close/i })
    expect(close.closest('[data-slot="tooltip-trigger"]')).toBeNull()
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('by default (no onOpenAutoFocus opt-out) does not prevent Radix autofocus', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Test dialog</DialogTitle>
          <input aria-label="Search" />
        </DialogContent>
      </Dialog>
    )

    const event = new Event('focusOutside', { cancelable: true })
    screen.getByRole('dialog').dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('opting into preventCloseButtonAutoFocus does prevent the autofocus event', () => {
    render(
      <Dialog open>
        <DialogContent onOpenAutoFocus={preventCloseButtonAutoFocus}>
          <DialogTitle>Test dialog</DialogTitle>
        </DialogContent>
      </Dialog>
    )

    const event = new Event('focus', { cancelable: true })
    preventCloseButtonAutoFocus(event)
    expect(event.defaultPrevented).toBe(true)
  })
})
