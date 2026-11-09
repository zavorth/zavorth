import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { $previewTabs } from '@/store/preview'
import { $desktopWidgets, getDesktopWidget } from '@/store/widgets'
import { PrismWidgetCard } from './prism-widget-card'

describe('PrismWidgetCard Component', () => {
  beforeEach(() => {
    $desktopWidgets.set({})
    $previewTabs.set([])
  })

  it('renders widget title, template badge, and iframe with WIDGET_SHELL_CLASS', () => {
    const { container } = render(
      <PrismWidgetCard
        spec={{
          id: 'test-widget',
          title: 'System Health',
          template: 'metric-card',
          pinned: false
        }}
      />
    )

    const card = container.querySelector('[data-slot="aui_prism-widget-card"]')
    expect(card).toBeTruthy()
    expect(card?.className).toContain('rounded-3xl')

    expect(screen.getByText('System Health')).toBeTruthy()
    expect(screen.getByText('metric-card')).toBeTruthy()

    const iframe = screen.getByTitle('System Health')
    expect(iframe).toBeTruthy()
    expect(iframe.getAttribute('sandbox')).toContain('allow-scripts')
  })

  it('toggles pin state on click without emojis', () => {
    render(
      <PrismWidgetCard
        spec={{
          id: 'test-widget-pin',
          title: 'Pin Test Widget',
          pinned: false
        }}
      />
    )

    const pinButton = screen.getByLabelText('Pin widget')
    expect(pinButton).toBeTruthy()

    fireEvent.click(pinButton)
    expect(getDesktopWidget('test-widget-pin')?.pinned).toBe(true)

    expect(screen.getByLabelText('Unpin widget')).toBeTruthy()
  })

  it('opens in side panel on expand button click', () => {
    render(
      <PrismWidgetCard
        spec={{
          id: 'test-widget-expand',
          title: 'Expandable Widget'
        }}
      />
    )

    const expandButton = screen.getByLabelText('Open in side panel')
    expect(expandButton).toBeTruthy()

    fireEvent.click(expandButton)

    const tabs = $previewTabs.get()
    expect(tabs.length).toBe(1)
    expect(tabs[0].target.kind).toBe('widget')
    expect(tabs[0].target.label).toBe('Expandable Widget')
  })
})
