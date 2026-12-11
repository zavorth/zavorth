import { atom } from 'nanostores';
import type { DesktopWidgetSpec } from './contracts';
import { rendererLogger } from '../logging/rendererLogger.js';

const WIDGETS_STORAGE_KEY = 'zavorth.desktop.widgets.v2';

function loadPersistedWidgets(): Record<string, DesktopWidgetSpec> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(WIDGETS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, DesktopWidgetSpec> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (val && typeof val === 'object' && !Array.isArray(val) && typeof (val as DesktopWidgetSpec).id === 'string') {
        result[key] = val as DesktopWidgetSpec;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function persistWidgets(widgets: Record<string, DesktopWidgetSpec>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(WIDGETS_STORAGE_KEY, JSON.stringify(widgets));
  } catch (error) { rendererLogger.debug('Ignore quota errors in restricted environments', error); }
}

export const $desktopWidgets = atom<Record<string, DesktopWidgetSpec>>(loadPersistedWidgets());

$desktopWidgets.subscribe((val) => {
  persistWidgets(val);
});

export const $activeRailWidgetId = atom<string | null>(null);

type RailOpenCallback = (widgetId: string) => void;
const railOpenSubscribers = new Set<RailOpenCallback>();

export function onOpenWidgetInRail(callback: RailOpenCallback): () => void {
  railOpenSubscribers.add(callback);
  return () => {
    railOpenSubscribers.delete(callback);
  };
}

export function getDesktopWidget(widgetId: string): DesktopWidgetSpec | null {
  const current = $desktopWidgets.get();
  return current[widgetId] ?? null;
}

export function upsertDesktopWidget(spec: Partial<DesktopWidgetSpec> & { title: string }): DesktopWidgetSpec {
  const now = Date.now();
  const widgetId = spec.id?.trim() || `widget_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const current = $desktopWidgets.get();
  const existing = current[widgetId];

  const merged: DesktopWidgetSpec = {
    id: widgetId,
    title: spec.title.trim() || spec.template || widgetId,
    template: spec.template || existing?.template,
    widgetCode: spec.widgetCode !== undefined ? spec.widgetCode : existing?.widgetCode,
    report: spec.report !== undefined ? spec.report : existing?.report,
    size: spec.size || existing?.size || 'inline',
    pinned: spec.pinned !== undefined ? spec.pinned : existing?.pinned ?? false,
    sessionId: spec.sessionId || existing?.sessionId,
    capabilities: spec.capabilities || existing?.capabilities,
    state: spec.state !== undefined ? { ...(existing?.state ?? {}), ...spec.state } : existing?.state ?? {},
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  $desktopWidgets.set({
    ...current,
    [widgetId]: merged,
  });

  return merged;
}

export function togglePinDesktopWidget(widgetId: string): boolean {
  const current = $desktopWidgets.get();
  const widget = current[widgetId];
  if (!widget) return false;

  const nextPinned = !widget.pinned;
  $desktopWidgets.set({
    ...current,
    [widgetId]: {
      ...widget,
      pinned: nextPinned,
      updatedAt: Date.now(),
    },
  });
  return nextPinned;
}

export interface WidgetStateSyncEvent {
  readonly widgetId: string;
  readonly sessionId?: string;
  readonly state: Record<string, unknown>;
  readonly patch: Record<string, unknown>;
}

type WidgetStateSyncDispatcher = (event: WidgetStateSyncEvent) => void;
let stateSyncDispatcher: WidgetStateSyncDispatcher | null = null;

export function registerWidgetStateSyncDispatcher(dispatcher: WidgetStateSyncDispatcher): () => void {
  stateSyncDispatcher = dispatcher;
  return () => {
    if (stateSyncDispatcher === dispatcher) {
      stateSyncDispatcher = null;
    }
  };
}

export function setDesktopWidgetState(widgetId: string, patch: Record<string, unknown>): void {
  const current = $desktopWidgets.get();
  const widget = current[widgetId];
  if (!widget) return;

  const nextState = {
    ...(widget.state ?? {}),
    ...patch,
  };

  $desktopWidgets.set({
    ...current,
    [widgetId]: {
      ...widget,
      state: nextState,
      updatedAt: Date.now(),
    },
  });

  if (stateSyncDispatcher) {
    try {
      stateSyncDispatcher({
        widgetId,
        sessionId: widget.sessionId,
        state: nextState,
        patch,
      });
    } catch (error) { rendererLogger.debug('Gateway sync errors must never break local widget interaction.', error); }
  }
}

export function openWidgetInRail(widgetId: string): void {
  const widget = getDesktopWidget(widgetId);
  if (!widget) return;

  $activeRailWidgetId.set(widgetId);
  for (const sub of railOpenSubscribers) {
    sub(widgetId);
  }
}
