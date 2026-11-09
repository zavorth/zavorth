import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Dialog, DialogContent, DialogTitle } from './dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select'

afterEach(cleanup)

window.HTMLElement.prototype.scrollIntoView = vi.fn()
window.HTMLElement.prototype.hasPointerCapture = vi.fn()
window.HTMLElement.prototype.releasePointerCapture = vi.fn()

const flushEventLoop = () => new Promise(resolve => setTimeout(resolve, 10))

describe('Dialog and Portalled Select Dismissal Coordination', () => {
  it('dismisses only open select dropdown without closing enclosing dialog on overlay click', async () => {
    const onOpenChange = vi.fn()
    render(
      <Dialog onOpenChange={onOpenChange} open>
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

    await flushEventLoop()

    const overlay = document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement
    expect(overlay).toBeTruthy()
    expect(screen.getByText('Option A')).toBeTruthy()

    fireEvent.pointerDown(overlay, { button: 0 })
    fireEvent.pointerUp(overlay, { button: 0 })
    fireEvent.click(overlay, { button: 0 })

    await flushEventLoop()

    expect(screen.queryByText('Option A')).toBeNull()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })

  it('closes dialog on overlay press when no nested dropdown is active', async () => {
    const onOpenChange = vi.fn()
    render(
      <Dialog onOpenChange={onOpenChange} open>
        <DialogContent>
          <DialogTitle>Test dialog</DialogTitle>
          <Select>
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

    await flushEventLoop()

    const overlay = document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement
    fireEvent.pointerDown(overlay, { button: 0 })
    fireEvent.pointerUp(overlay, { button: 0 })
    fireEvent.click(overlay, { button: 0 })
    await flushEventLoop()

    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
