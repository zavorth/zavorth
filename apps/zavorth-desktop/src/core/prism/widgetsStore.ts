import { atom } from 'nanostores';
import type { DesktopWidgetOutcome, DesktopWidgetSpec } from './contracts';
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

export interface WidgetJsonPatchOp {
  readonly op: 'add' | 'replace' | 'remove';
  readonly path: string;
  readonly value?: unknown;
}

export interface WidgetStateSyncEvent {
  readonly widgetId: string;
  readonly sessionId?: string;
  readonly state: Record<string, unknown>;
  readonly patch: Record<string, unknown>;
  readonly delta: readonly WidgetJsonPatchOp[];
  readonly origin: 'local' | 'remote';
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

function buildJsonPatchOps(
  previous: Readonly<Record<string, unknown>>,
  patch: Readonly<Record<string, unknown>>,
): WidgetJsonPatchOp[] {
  const ops: WidgetJsonPatchOp[] = [];
  for (const [key, value] of Object.entries(patch)) {
    const encodedPath = `/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`;
    if (value === undefined) {
      if (key in previous) {
        ops.push({ op: 'remove', path: encodedPath });
      }
    } else {
      ops.push({
        op: key in previous ? 'replace' : 'add',
        path: encodedPath,
        value,
      });
    }
  }
  return ops;
}

export function setDesktopWidgetState(
  widgetId: string,
  patch: Record<string, unknown>,
  options?: { readonly origin?: 'local' | 'remote' },
): void {
  const current = $desktopWidgets.get();
  const widget = current[widgetId];
  if (!widget) return;

  const previousState = widget.state ?? {};
  const nextState: Record<string, unknown> = { ...previousState };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) {
      delete nextState[key];
    } else {
      nextState[key] = value;
    }
  }

  $desktopWidgets.set({
    ...current,
    [widgetId]: {
      ...widget,
      state: nextState,
      updatedAt: Date.now(),
    },
  });

  const origin = options?.origin ?? 'local';
  if (origin === 'local' && stateSyncDispatcher) {
    const delta = buildJsonPatchOps(previousState, patch);
    try {
      stateSyncDispatcher({
        widgetId,
        sessionId: widget.sessionId,
        state: nextState,
        patch,
        delta,
        origin: 'local',
      });
    } catch (error) {
      rendererLogger.debug('Gateway sync errors must never break local widget interaction.', error);
    }
  }
}

export function resetDesktopWidgetState(widgetId: string): void {
  const current = $desktopWidgets.get();
  const widget = current[widgetId];
  if (!widget) return;

  const previousState = widget.state ?? {};
  const delta: WidgetJsonPatchOp[] = Object.keys(previousState).map((key) => ({
    op: 'remove',
    path: `/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`,
  }));

  $desktopWidgets.set({
    ...current,
    [widgetId]: {
      ...widget,
      state: {},
      updatedAt: Date.now(),
    },
  });

  if (stateSyncDispatcher && delta.length > 0) {
    try {
      stateSyncDispatcher({
        widgetId,
        sessionId: widget.sessionId,
        state: {},
        patch: {},
        delta,
        origin: 'local',
      });
    } catch (error) {
      rendererLogger.debug('Gateway sync errors must never break local widget reset.', error);
    }
  }
}

/**
 * Applies an inbound AG-UI RFC 6902 STATE_DELTA patch array from the gateway
 * or a coupled external agent without re-emitting a local sync event (anti-echo).
 */
export function applyRemoteWidgetStateDelta(
  widgetId: string,
  delta: readonly WidgetJsonPatchOp[],
): boolean {
  const current = $desktopWidgets.get();
  const widget = current[widgetId];
  if (!widget || !Array.isArray(delta) || delta.length === 0) return false;

  const patch: Record<string, unknown> = {};
  for (const op of delta) {
    if (!op || typeof op.path !== 'string') continue;
    const key = op.path.replace(/^\/+/, '').replace(/~1/g, '/').replace(/~0/g, '~');
    if (!key) continue;
    patch[key] = op.op === 'remove' ? undefined : op.value;
  }

  if (Object.keys(patch).length === 0) return false;
  setDesktopWidgetState(widgetId, patch, { origin: 'remote' });
  return true;
}

/** State key under which the structured widget outcome is persisted. */
export const WIDGET_OUTCOME_STATE_KEY = '__outcome';

/** Records a widget's structured outcome into its synced state. */
export function recordDesktopWidgetOutcome(
  widgetId: string,
  outcome: Omit<DesktopWidgetOutcome, 'recordedAt'> & { readonly recordedAt?: number },
): DesktopWidgetOutcome | null {
  const widget = getDesktopWidget(widgetId);
  if (!widget) return null;
  const recorded: DesktopWidgetOutcome = {
    kind: outcome.kind,
    summary: outcome.summary,
    data: outcome.data,
    recordedAt: outcome.recordedAt ?? Date.now(),
  };
  setDesktopWidgetState(widgetId, { [WIDGET_OUTCOME_STATE_KEY]: recorded });
  return recorded;
}

/** Reads the persisted outcome, validating its shape before trusting it. */
export function getDesktopWidgetOutcome(widgetId: string): DesktopWidgetOutcome | null {
  const widget = getDesktopWidget(widgetId);
  const raw = widget?.state?.[WIDGET_OUTCOME_STATE_KEY];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.kind !== 'string' || typeof candidate.summary !== 'string') return null;
  if (!candidate.data || typeof candidate.data !== 'object' || Array.isArray(candidate.data)) return null;
  return {
    kind: candidate.kind,
    summary: candidate.summary,
    data: candidate.data as Record<string, unknown>,
    recordedAt: typeof candidate.recordedAt === 'number' ? candidate.recordedAt : 0,
  };
}

export function openWidgetInRail(widgetId: string): void {
  const widget = getDesktopWidget(widgetId);
  if (!widget) return;

  $activeRailWidgetId.set(widgetId);
  for (const sub of railOpenSubscribers) {
    sub(widgetId);
  }
}
