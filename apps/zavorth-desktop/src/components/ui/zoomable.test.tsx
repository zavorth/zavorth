/**
 * Test suite: Zoomable
 * Sovereign Zavorth Desktop Verification Contract
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { Zoomable } from './zoomable'

afterEach(cleanup)

describe('Zoomable', () => {
  it('opens the full-view overlay when the trigger is clicked', () => {
    render(
      <Zoomable label="Open diagram" overlay={<div data-testid="overlay">Expanded diagram</div>}>
        <div>Inline diagram</div>
      </Zoomable>
    )

    expect(screen.queryByTestId('overlay')).toBeNull()
    fireEvent.click(screen.getByTitle('Open diagram'))
    expect(screen.getByTestId('overlay')).toBeTruthy()
  })

  it('gives the full-view stage flex space inside the fixed-height dialog', () => {
    render(
      <Zoomable label="Open diagram" overlay={<div data-testid="overlay">Expanded diagram</div>}>
        <div>Inline diagram</div>
      </Zoomable>
    )

    fireEvent.click(screen.getByTitle('Open diagram'))

    const dialog = screen.getByRole('dialog')
    const body = dialog.firstElementChild

    expect(body?.classList.contains('flex-1')).toBe(true)
    expect(body?.classList.contains('min-h-0')).toBe(true)

    const stage = body?.querySelector('.flex-1.overflow-hidden')

    expect(stage).toBeTruthy()
    expect(stage?.contains(screen.getByTestId('overlay'))).toBe(true)
  })
})
