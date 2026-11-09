import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ShareControls } from './share-controls'

describe('ShareControls dialog integration', () => {
  afterEach(() => {
    cleanup()
  })

  it('reveals modal dialog upon activating button affordance', async () => {
    render(<ShareControls shareCode="map-code" />)

    const triggerElement = screen.getByRole('button', { name: 'Import / export map' })

    fireEvent.pointerMove(triggerElement, { pointerType: 'mouse' })
    expect((await screen.findByRole('tooltip')).textContent).toContain('Import / export map')

    fireEvent.click(triggerElement)

    const dialogElement = await screen.findByRole('dialog')
    expect(within(dialogElement).getByRole('heading', { name: 'Import / export map' })).toBeTruthy()
  })
})
