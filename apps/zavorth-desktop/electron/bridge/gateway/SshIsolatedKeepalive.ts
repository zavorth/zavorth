/**
 * Long-lived keep-alive WebSocket from Electron main for every published
 * SSH-isolated backend. Accepted WebSockets count as ownership liveness for
 * idle-exit; renderer sockets can vanish while Desktop still owns the
 * backend via its SSH connection. Sticky spawn artifacts (owner-nonce,
 * token file, lockfile) are NOT liveness and must not suppress idle-exit.
 * On drop the registry reconnects with capped exponential backoff; while
 * down the backend may idle-exit as before. Never consults nonce/lock files.
 */

import { buildGatewayWsUrl } from './ConnectionProfile.js';

export interface SshIsolatedKeepaliveTarget {
  baseUrl: string;
  token: string;
}

interface KeepaliveSocketLike {
  close?: () => void;
  url?: string;
  addEventListener?: (type: string, handler: (event?: unknown) => void) => void;
  on?: (type: string, handler: (event?: unknown) => void) => void;
}

export interface SshIsolatedKeepaliveOptions {
  WebSocketImpl?: (new (url: string) => KeepaliveSocketLike) | null;
  buildWsUrl?: (baseUrl: string, token: string) => string;
  log?: (message: string) => void;
  reconnectDelayMs?: number;
}

interface KeepaliveEntry {
  failures: number;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  scope: string;
  socket: KeepaliveSocketLike | null;
  target: SshIsolatedKeepaliveTarget;
}

const DEFAULT_RECONNECT_DELAY_MS = 2_000;
const MAX_RECONNECT_DELAY_MS = 30_000;

export interface SshIsolatedKeepaliveRegistry {
  isArmed(scope: string): boolean;
  openUrl(scope: string): string | null;
  start(scope: string, target: SshIsolatedKeepaliveTarget): void;
  stop(scope: string): void;
  stopAll(): void;
}

export function createSshIsolatedKeepaliveRegistry(
  options: SshIsolatedKeepaliveOptions = {},
): SshIsolatedKeepaliveRegistry {
  const WebSocketImpl =
    'WebSocketImpl' in options
      ? options.WebSocketImpl
      : ((globalThis as { WebSocket?: unknown }).WebSocket as SshIsolatedKeepaliveOptions['WebSocketImpl']);
  const buildWsUrl = options.buildWsUrl ?? buildGatewayWsUrl;
  const log = options.log;
  const reconnectDelayMs = options.reconnectDelayMs ?? DEFAULT_RECONNECT_DELAY_MS;
  const entries = new Map<string, KeepaliveEntry>();

  function clearTimer(entry: KeepaliveEntry): void {
    if (entry.reconnectTimer === null) {
      return;
    }

    clearTimeout(entry.reconnectTimer);
    entry.reconnectTimer = null;
  }

  function closeSocket(entry: KeepaliveEntry): void {
    const socket = entry.socket;
    entry.socket = null;

    if (!socket) {
      return;
    }

    try {
      socket.close?.();
    } catch {
      void 0;
    }
  }

  function scheduleReconnect(entry: KeepaliveEntry): void {
    if (entries.get(entry.scope) !== entry || entry.reconnectTimer !== null) {
      return;
    }

    // A dead tunnel would otherwise be redialled every 2s until teardown.
    const delay = Math.min(reconnectDelayMs * 2 ** entry.failures, MAX_RECONNECT_DELAY_MS);
    entry.failures += 1;
    entry.reconnectTimer = setTimeout(() => {
      entry.reconnectTimer = null;
      connect(entry);
    }, delay);
    entry.reconnectTimer.unref?.();
  }

  function connect(entry: KeepaliveEntry): void {
    if (entries.get(entry.scope) !== entry) {
      return;
    }

    clearTimer(entry);
    closeSocket(entry);

    if (!WebSocketImpl) {
      scheduleReconnect(entry);
      return;
    }

    let socket: KeepaliveSocketLike;
    let url: string;

    try {
      url = buildWsUrl(entry.target.baseUrl, entry.target.token);
      socket = new WebSocketImpl(url);
    } catch (error) {
      log?.(
        `[ssh] keep-alive WS failed to open for ${entry.scope}: ${error instanceof Error ? error.message : String(error)}`,
      );
      scheduleReconnect(entry);
      return;
    }

    entry.socket = socket;

    const abandonIfStale = (): void => {
      if (entries.get(entry.scope) !== entry || entry.socket !== socket) {
        return;
      }

      entry.socket = null;
      scheduleReconnect(entry);
    };

    const onOpen = (): void => {
      if (entry.socket === socket) {
        entry.failures = 0;
      }
    };

    if (typeof socket.addEventListener === 'function') {
      socket.addEventListener('open', onOpen);
      socket.addEventListener('close', abandonIfStale);
      socket.addEventListener('error', abandonIfStale);
    } else if (typeof socket.on === 'function') {
      socket.on('open', onOpen);
      socket.on('close', abandonIfStale);
      socket.on('error', abandonIfStale);
    }
  }

  function start(scope: string, target: SshIsolatedKeepaliveTarget): void {
    if (typeof scope !== 'string') {
      return;
    }

    const baseUrl = typeof target?.baseUrl === 'string' ? target.baseUrl : '';
    const token = typeof target?.token === 'string' ? target.token : '';

    if (!baseUrl || !token) {
      return;
    }

    stop(scope);

    const entry: KeepaliveEntry = {
      failures: 0,
      reconnectTimer: null,
      scope,
      socket: null,
      target: { baseUrl, token },
    };
    entries.set(scope, entry);
    connect(entry);
  }

  function stop(scope: string): void {
    const entry = entries.get(scope);

    if (!entry) {
      return;
    }

    entries.delete(scope);
    clearTimer(entry);
    closeSocket(entry);
  }

  function stopAll(): void {
    for (const scope of [...entries.keys()]) {
      stop(scope);
    }
  }

  function isArmed(scope: string): boolean {
    return entries.has(scope);
  }

  function openUrl(scope: string): string | null {
    const url = entries.get(scope)?.socket?.url;
    return typeof url === 'string' ? url : null;
  }

  return { isArmed, openUrl, start, stop, stopAll };
}
