import { atom } from 'nanostores';
import { getRendererGatewayClient } from '../gateway/RendererGatewayClient.js';
import { desktopBridge } from '../bridge/DesktopBridge.js';

export type WatchKind = 'file' | 'port' | 'command';
export type WatchStatus = 'idle' | 'running' | 'cooldown' | 'paused';

export interface ZeroTokenWatchItem {
  readonly id: string;
  readonly kind: WatchKind;
  readonly target: string;
  readonly command?: string;
  readonly status: WatchStatus;
  readonly wakeCount: number;
  readonly lastWakeAtMs: number | null;
  readonly cooldownMs: number;
  readonly tokensSpent: 0;
}

export interface CreateWatchInput {
  readonly id?: string;
  readonly kind: WatchKind;
  readonly target: string;
  readonly command?: string;
  readonly cooldownMs?: number;
  readonly debounceMs?: number;
  readonly maxWakes?: number;
}

export interface WatchEventPayload {
  readonly watchId: string;
  readonly status?: WatchStatus;
  readonly wakeCount?: number;
  readonly lastWakeAtMs?: number;
  readonly error?: string;
}

export const $watchesList = atom<readonly ZeroTokenWatchItem[]>([]);
export const $watchesLoading = atom<boolean>(false);
export const $watchesError = atom<string | null>(null);

const IPC_WATCHES_PREFIX = 'zavorth:watches';

interface GatewayRpcClient {
  call<P, R>(method: string, params: P): Promise<R>;
}

function resolveRpcClient(): GatewayRpcClient | null {
  const client = getRendererGatewayClient();
  if (client && typeof (client as unknown as GatewayRpcClient).call === 'function') {
    return client as unknown as GatewayRpcClient;
  }
  return null;
}

export async function fetchWatches(): Promise<readonly ZeroTokenWatchItem[]> {
  $watchesLoading.set(true);
  $watchesError.set(null);

  try {
    const rpc = resolveRpcClient();
    if (rpc) {
      const items = await rpc.call<Record<string, never>, readonly ZeroTokenWatchItem[]>(
        'watches.list',
        {},
      );
      const sanitized = Array.isArray(items) ? items.map(normalizeWatchItem) : [];
      $watchesList.set(sanitized);
      return sanitized;
    }

    if (desktopBridge.isElectron) {
      const items = await desktopBridge.ipcInvoke<readonly ZeroTokenWatchItem[]>(
        `${IPC_WATCHES_PREFIX}:list`,
      );
      const sanitized = Array.isArray(items) ? items.map(normalizeWatchItem) : [];
      $watchesList.set(sanitized);
      return sanitized;
    }

    // Honest empty list with error when disconnected / no backend available
    $watchesList.set([]);
    $watchesError.set('Gateway and desktop IPC are unavailable');
    return [];
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to fetch zero-token watches';
    $watchesError.set(message);
    $watchesList.set([]);
    return [];
  } finally {
    $watchesLoading.set(false);
  }
}

export async function addWatch(input: CreateWatchInput): Promise<ZeroTokenWatchItem | null> {
  const target = input.target.trim();
  if (!target) {
    $watchesError.set('Target cannot be empty');
    return null;
  }

  const id = input.id?.trim() || `watch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const item: ZeroTokenWatchItem = {
    id,
    kind: input.kind,
    target,
    command: input.command?.trim() || undefined,
    status: 'idle',
    wakeCount: 0,
    lastWakeAtMs: null,
    cooldownMs: input.cooldownMs ?? 2000,
    tokensSpent: 0,
  };

  $watchesLoading.set(true);
  $watchesError.set(null);

  try {
    const rpc = resolveRpcClient();
    if (rpc) {
      await rpc.call('watches.add', item);
    } else if (desktopBridge.isElectron) {
      await desktopBridge.ipcInvoke(`${IPC_WATCHES_PREFIX}:add`, item);
    } else {
      throw new Error('Gateway disconnected: cannot register watch without active gateway');
    }

    const current = $watchesList.get();
    const updated = [...current.filter((w) => w.id !== id), item];
    $watchesList.set(updated);
    return item;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to add watch';
    $watchesError.set(message);
    return null;
  } finally {
    $watchesLoading.set(false);
  }
}

export async function pauseWatch(watchId: string): Promise<boolean> {
  $watchesError.set(null);
  try {
    const rpc = resolveRpcClient();
    if (rpc) {
      await rpc.call('watches.pause', { id: watchId });
    } else if (desktopBridge.isElectron) {
      await desktopBridge.ipcInvoke(`${IPC_WATCHES_PREFIX}:pause`, { id: watchId });
    }

    const current = $watchesList.get();
    $watchesList.set(
      current.map((w) => (w.id === watchId ? { ...w, status: 'paused' as const } : w)),
    );
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : `Failed to pause watch ${watchId}`;
    $watchesError.set(message);
    return false;
  }
}

export async function resumeWatch(watchId: string): Promise<boolean> {
  $watchesError.set(null);
  try {
    const rpc = resolveRpcClient();
    if (rpc) {
      await rpc.call('watches.resume', { id: watchId });
    } else if (desktopBridge.isElectron) {
      await desktopBridge.ipcInvoke(`${IPC_WATCHES_PREFIX}:resume`, { id: watchId });
    }

    const current = $watchesList.get();
    $watchesList.set(
      current.map((w) => (w.id === watchId ? { ...w, status: 'idle' as const } : w)),
    );
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : `Failed to resume watch ${watchId}`;
    $watchesError.set(message);
    return false;
  }
}

export async function removeWatch(watchId: string): Promise<boolean> {
  $watchesError.set(null);
  try {
    const rpc = resolveRpcClient();
    if (rpc) {
      await rpc.call('watches.remove', { id: watchId });
    } else if (desktopBridge.isElectron) {
      await desktopBridge.ipcInvoke(`${IPC_WATCHES_PREFIX}:remove`, { id: watchId });
    }

    const current = $watchesList.get();
    $watchesList.set(current.filter((w) => w.id !== watchId));
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : `Failed to remove watch ${watchId}`;
    $watchesError.set(message);
    return false;
  }
}

export function handleWatchEvent(event: WatchEventPayload): void {
  const current = $watchesList.get();
  $watchesList.set(
    current.map((w) => {
      if (w.id !== event.watchId) return w;
      return {
        ...w,
        status: event.status ?? w.status,
        wakeCount: event.wakeCount !== undefined ? event.wakeCount : w.wakeCount,
        lastWakeAtMs: event.lastWakeAtMs !== undefined ? event.lastWakeAtMs : w.lastWakeAtMs,
      };
    }),
  );
}

function normalizeWatchItem(raw: unknown): ZeroTokenWatchItem {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id : 'unknown-watch';
  const kind: WatchKind =
    r.kind === 'port' || r.kind === 'command' ? r.kind : 'file';
  const target = typeof r.target === 'string' ? r.target : '';
  const command = typeof r.command === 'string' ? r.command : undefined;
  const status: WatchStatus =
    r.status === 'running' || r.status === 'cooldown' || r.status === 'paused'
      ? r.status
      : 'idle';
  const wakeCount = typeof r.wakeCount === 'number' ? r.wakeCount : 0;
  const lastWakeAtMs = typeof r.lastWakeAtMs === 'number' ? r.lastWakeAtMs : null;
  const cooldownMs = typeof r.cooldownMs === 'number' ? r.cooldownMs : 2000;

  return {
    id,
    kind,
    target,
    command,
    status,
    wakeCount,
    lastWakeAtMs,
    cooldownMs,
    tokensSpent: 0,
  };
}

export function resetWatchesForTests(): void {
  $watchesList.set([]);
  $watchesLoading.set(false);
  $watchesError.set(null);
}

export function setWatchesForTests(items: readonly ZeroTokenWatchItem[]): void {
  $watchesList.set(items);
}
