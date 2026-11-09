import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ConfirmDialog } from './confirm-dialog'

afterEach(cleanup)

describe('ConfirmDialog Secondary Action Handling', () => {
  function renderConfirmModalWithSecondary() {
    const onConfirm = vi.fn()
    const onClose = vi.fn()
    const onSecondary = vi.fn()

    render(
      <ConfirmDialog
        onClose={onClose}
        onConfirm={onConfirm}
        open
        secondaryAction={{ label: 'Remove from sidebar', onClick: onSecondary }}
        title="Remove worktree?"
      />
    )

    return { onClose, onConfirm, onSecondary }
  }

  it('triggers secondary callback and closes dialog without executing confirm', async () => {
    const { onClose, onConfirm, onSecondary } = renderConfirmModalWithSecondary()

    fireEvent.click(await screen.findByRole('button', { name: 'Remove from sidebar' }))

    expect(onSecondary).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('preserves default focus on primary action so enter key executes confirmation', async () => {
    const { onConfirm, onSecondary } = renderConfirmModalWithSecondary()

    const dialogContainer = await screen.findByRole('dialog')

    // eslint-disable-next-line no-restricted-globals
    await waitFor(() => expect(dialogContainer.contains(document.activeElement)).toBe(true))
    // eslint-disable-next-line no-restricted-globals
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' })

    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1))
    expect(onSecondary).not.toHaveBeenCalled()
  })
})
