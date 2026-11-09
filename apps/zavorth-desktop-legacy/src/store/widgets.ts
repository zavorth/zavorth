import { atom } from 'nanostores'

import { revealTreePane } from '@/components/pane-shell/tree/store'
import { persistentAtom, Codecs } from '@/lib/persisted'
import { openPreview, type PreviewTarget } from './preview'

export interface DesktopWidgetCapabilities {
  readonly netOrigins?: readonly string[] | string[]
  readonly tools?: readonly string[] | string[]
}

export interface DesktopWidgetSpec {
  id: string
  title: string
  template?: string
  widgetCode?: string
  report?: Record<string, unknown>
  size?: 'inline' | 'compact' | 'expanded' | 'full' | string
  pinned?: boolean
  sessionId?: string
  capabilities?: DesktopWidgetCapabilities
  state?: Record<string, unknown>
  createdAt: number
  updatedAt: number
}

const WIDGETS_STORAGE_KEY = 'zavorth.desktop.widgets.v1'

export const $desktopWidgets = persistentAtom<Record<string, DesktopWidgetSpec>>(
  WIDGETS_STORAGE_KEY,
  {},
  Codecs.json<Record<string, DesktopWidgetSpec>>(raw => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {}
    }

    const result: Record<string, DesktopWidgetSpec> = {}
    for (const [key, val] of Object.entries(raw)) {
      if (val && typeof val === 'object' && !Array.isArray(val) && typeof (val as DesktopWidgetSpec).id === 'string') {
        result[key] = val as DesktopWidgetSpec
      }
    }
    return result
  })
)

export function getDesktopWidget(widgetId: string): DesktopWidgetSpec | null {
  const current = $desktopWidgets.get()
  return current[widgetId] ?? null
}

export function upsertDesktopWidget(spec: Partial<DesktopWidgetSpec> & { title: string }): DesktopWidgetSpec {
  const now = Date.now()
  const widgetId = spec.id?.trim() || `widget_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  const current = $desktopWidgets.get()
  const existing = current[widgetId]

  const merged: DesktopWidgetSpec = {
    id: widgetId,
    title: spec.title.trim() || 'Interactive Widget',
    template: spec.template || existing?.template,
    widgetCode: spec.widgetCode !== undefined ? spec.widgetCode : existing?.widgetCode,
    report: spec.report !== undefined ? spec.report : existing?.report,
    size: spec.size || existing?.size || 'inline',
    pinned: spec.pinned !== undefined ? spec.pinned : existing?.pinned ?? false,
    sessionId: spec.sessionId || existing?.sessionId,
    capabilities: spec.capabilities || existing?.capabilities,
    state: spec.state !== undefined ? { ...(existing?.state ?? {}), ...spec.state } : existing?.state ?? {},
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  }

  $desktopWidgets.set({
    ...current,
    [widgetId]: merged
  })

  return merged
}

export function togglePinDesktopWidget(widgetId: string): boolean {
  const current = $desktopWidgets.get()
  const widget = current[widgetId]
  if (!widget) return false

  const nextPinned = !widget.pinned
  $desktopWidgets.set({
    ...current,
    [widgetId]: {
      ...widget,
      pinned: nextPinned,
      updatedAt: Date.now()
    }
  })
  return nextPinned
}

export function setDesktopWidgetState(widgetId: string, patch: Record<string, unknown>): void {
  const current = $desktopWidgets.get()
  const widget = current[widgetId]
  if (!widget) return

  $desktopWidgets.set({
    ...current,
    [widgetId]: {
      ...widget,
      state: {
        ...(widget.state ?? {}),
        ...patch
      },
      updatedAt: Date.now()
    }
  })
}

export function widgetPreviewTarget(widget: DesktopWidgetSpec): PreviewTarget {
  return {
    kind: 'widget',
    label: widget.title,
    source: widget.id,
    url: widget.id,
    widgetId: widget.id
  }
}

export function openWidgetInRail(widgetId: string): void {
  const widget = getDesktopWidget(widgetId)
  if (!widget) return

  openPreview(widgetPreviewTarget(widget))
  revealTreePane('preview')
}
