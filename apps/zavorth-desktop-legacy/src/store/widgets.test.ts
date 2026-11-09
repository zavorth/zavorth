import { beforeEach, describe, expect, it } from 'vitest'

import { $previewTabs } from '@/store/preview'
import {
  $desktopWidgets,
  getDesktopWidget,
  openWidgetInRail,
  setDesktopWidgetState,
  togglePinDesktopWidget,
  upsertDesktopWidget,
  widgetPreviewTarget
} from './widgets'

describe('Desktop Widgets Store', () => {
  beforeEach(() => {
    $desktopWidgets.set({})
    $previewTabs.set([])
  })

  it('upserts a new widget and defaults title and timestamp', () => {
    const created = upsertDesktopWidget({
      title: 'Metrics Monitor',
      template: 'metric-card',
      report: { value: '99.9%' }
    })

    expect(created.id).toBeDefined()
    expect(created.title).toBe('Metrics Monitor')
    expect(created.template).toBe('metric-card')
    expect(created.report).toEqual({ value: '99.9%' })
    expect(created.pinned).toBe(false)

    const stored = getDesktopWidget(created.id)
    expect(stored).toEqual(created)
  })

  it('toggles widget pinned state', () => {
    const widget = upsertDesktopWidget({
      id: 'w-1',
      title: 'Pinned Widget',
      pinned: false
    })

    expect(togglePinDesktopWidget('w-1')).toBe(true)
    expect(getDesktopWidget('w-1')?.pinned).toBe(true)

    expect(togglePinDesktopWidget('w-1')).toBe(false)
    expect(getDesktopWidget('w-1')?.pinned).toBe(false)
  })

  it('updates widget reactive state', () => {
    upsertDesktopWidget({
      id: 'w-state',
      title: 'Stateful Widget',
      state: { counter: 1 }
    })

    setDesktopWidgetState('w-state', { counter: 2, status: 'ok' })
    const updated = getDesktopWidget('w-state')
    expect(updated?.state).toEqual({ counter: 2, status: 'ok' })
  })

  it('produces valid preview target for right rail', () => {
    const widget = upsertDesktopWidget({
      id: 'w-preview',
      title: 'Analytics'
    })

    const target = widgetPreviewTarget(widget)
    expect(target).toEqual({
      kind: 'widget',
      label: 'Analytics',
      source: 'w-preview',
      url: 'w-preview',
      widgetId: 'w-preview'
    })
  })

  it('opens widget in rail by appending a tab to previewTabs', () => {
    upsertDesktopWidget({
      id: 'w-open',
      title: 'Live Chart'
    })

    openWidgetInRail('w-open')

    const tabs = $previewTabs.get()
    expect(tabs.length).toBe(1)
    expect(tabs[0].target.kind).toBe('widget')
    expect(tabs[0].target.label).toBe('Live Chart')
  })
})
