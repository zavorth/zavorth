import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { ActionsContextMenu, ActionsMenu, type MenuKit } from './actions-menu'

afterEach(cleanup)

it.each(['dropdown', 'context'] as const)('evaluates %s menu items on demand and executes selected callback', async menuType => {
  const handleSelect = vi.fn()
  const initialItems = vi.fn((kit: MenuKit) => <kit.Item onSelect={handleSelect}>Original action</kit.Item>)
  const updatedItems = vi.fn((kit: MenuKit) => <kit.Item onSelect={handleSelect}>Latest action</kit.Item>)
  const MenuComponent = menuType === 'dropdown' ? ActionsMenu : ActionsContextMenu

  const renderView = (renderItems: typeof initialItems) => (
    <MenuComponent items={renderItems}>
      <button type="button">Actions</button>
    </MenuComponent>
  )

  const { rerender } = render(renderView(initialItems))
  expect(initialItems).not.toHaveBeenCalled()
  rerender(renderView(updatedItems))
  expect(updatedItems).not.toHaveBeenCalled()

  const triggerButton = screen.getByRole('button', { name: 'Actions' })

  if (menuType === 'dropdown') {
    fireEvent.pointerDown(triggerButton, { button: 0, pointerType: 'mouse' })
  } else {
    fireEvent.contextMenu(triggerButton, { clientX: 20, clientY: 20 })
  }

  fireEvent.click(await screen.findByRole('menuitem', { name: 'Latest action' }))
  expect(handleSelect).toHaveBeenCalledTimes(1)
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  const renderedCountAfterClose = updatedItems.mock.calls.length
  rerender(renderView(updatedItems))
  expect(updatedItems).toHaveBeenCalledTimes(renderedCountAfterClose)
})
