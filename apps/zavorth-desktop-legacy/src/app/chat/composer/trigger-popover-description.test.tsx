import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { I18nProvider } from '@/i18n'

import { ComposerTriggerPopover } from './trigger-popover'

afterEach(cleanup)

describe('Composer Trigger Popover Help Tooltip', () => {
  it('reveals the complete slash description on hover without intercepting selection', async () => {
    const longDescription = 'Complete command help '.repeat(20)
    const triggerItem = {
      id: '/proof',
      type: 'slash',
      label: 'proof',
      metadata: { display: '/proof', meta: longDescription }
    }
    const onPickSpy = vi.fn()

    render(
      <I18nProvider configClient={null} initialLocale="en">
        <ComposerTriggerPopover
          activeIndex={0}
          items={[triggerItem]}
          kind="/"
          loading={false}
          onHover={vi.fn()}
          onPick={onPickSpy}
        />
      </I18nProvider>
    )

    const buttonRow = screen.getByRole('button')
    fireEvent.pointerMove(buttonRow, { pointerType: 'mouse' })
    expect((await screen.findByRole('tooltip')).textContent).toBe(longDescription)

    fireEvent.click(buttonRow)
    expect(onPickSpy).toHaveBeenCalledWith(triggerItem)
  })
})
