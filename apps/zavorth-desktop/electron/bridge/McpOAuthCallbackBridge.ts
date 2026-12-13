import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { IPC_CHANNELS } from '../../src/core/contracts/IpcContracts.js';

const DEFAULT_WAIT_TIMEOUT_MS = 5 * 60 * 1000;
const MAX_PENDING_LISTENERS = 8;

const DONE_HTML =
  '<!doctype html><meta charset="utf-8"><title>Authorization received</title>' +
  '<body style="font:15px system-ui;margin:3rem;text-align:center">' +
  '<h2>&#10003; Authorization received</h2>' +
  '<p>You can close this window and return to Zavorth.</p>' +
  '<script>setTimeout(()=>window.close(),800)</script>';

export interface McpOAuthCallbackResult {
  readonly code: string | null;
  readonly error: string | null;
  readonly iss: string | null;
  readonly state: string | null;
}

interface PendingListener {
  result: McpOAuthCallbackResult | null;
  server: http.Server;
  settled: boolean;
  waiters: Array<(result: McpOAuthCallbackResult) => void>;
}

const pendingListeners = new Map<string, PendingListener>();
let nextListenerSeq = 1;

function settleListener(id: string, result: McpOAuthCallbackResult): void {
  const entry = pendingListeners.get(id);
  if (!entry || entry.settled) return;
  entry.settled = true;
  entry.result = result;
  try {
    entry.server.close();
  } catch {
    // Listener already stopped
  }
  for (const waiter of entry.waiters.splice(0)) {
    waiter(result);
  }
}

function disposeListener(id: string): void {
  const entry = pendingListeners.get(id);
  if (!entry) return;
  if (!entry.settled) {
    settleListener(id, { code: null, error: 'cancelled', iss: null, state: null });
  }
  pendingListeners.delete(id);
}

/**
 * Registers ephemeral 127.0.0.1 loopback HTTP callback IPC handlers used by
 * MCP and provider OAuth PKCE authorization flows.
 */
export function registerMcpOAuthCallbackHandlers(): () => void {
  const handleListen = async (): Promise<{ id: string; redirectUri: string }> => {
    if (pendingListeners.size >= MAX_PENDING_LISTENERS) {
      throw new Error('Too many OAuth callback listeners are currently active');
    }
    const id = `oauth-cb-${nextListenerSeq++}`;
    let entry: PendingListener;
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        if (reqUrl.pathname === '/callback' || reqUrl.pathname === '/') {
          const code = reqUrl.searchParams.get('code');
          const error = reqUrl.searchParams.get('error');
          const iss = reqUrl.searchParams.get('iss');
          const state = reqUrl.searchParams.get('state');
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(DONE_HTML);
          settleListener(id, { code, error, iss, state });
          return;
        }
        res.writeHead(404);
        res.end();
      } catch {
        res.writeHead(400);
        res.end();
      }
    });

    entry = {
      result: null,
      server,
      settled: false,
      waiters: [],
    };
    pendingListeners.set(id, entry);

    const address = await new Promise<AddressInfo>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const info = server.address();
        if (!info || typeof info === 'string') {
          reject(new Error('Failed to bind OAuth loopback listener'));
          return;
        }
        resolve(info);
      });
    });

    return {
      id,
      redirectUri: `http://127.0.0.1:${address.port}/callback`,
    };
  };

  const handleWait = async (
    _event: IpcMainInvokeEvent,
    payload: { id?: string; timeoutMs?: number },
  ): Promise<McpOAuthCallbackResult> => {
    const id = String(payload?.id || '').trim();
    const entry = pendingListeners.get(id);
    if (!entry) {
      return { code: null, error: 'not_found', iss: null, state: null };
    }
    if (entry.settled && entry.result) {
      pendingListeners.delete(id);
      return entry.result;
    }
    const timeoutMs = Math.max(1000, Number(payload?.timeoutMs) || DEFAULT_WAIT_TIMEOUT_MS);
    return new Promise<McpOAuthCallbackResult>((resolve) => {
      const timer = setTimeout(() => {
        settleListener(id, { code: null, error: 'timeout', iss: null, state: null });
        pendingListeners.delete(id);
      }, timeoutMs);
      entry.waiters.push((result) => {
        clearTimeout(timer);
        pendingListeners.delete(id);
        resolve(result);
      });
    });
  };

  const handleCancel = (_event: IpcMainInvokeEvent, payload: { id?: string }): boolean => {
    const id = String(payload?.id || '').trim();
    if (!id || !pendingListeners.has(id)) return false;
    disposeListener(id);
    return true;
  };

  ipcMain.handle(IPC_CHANNELS.MCP_OAUTH_LISTEN, handleListen);
  ipcMain.handle(IPC_CHANNELS.MCP_OAUTH_WAIT, handleWait);
  ipcMain.handle(IPC_CHANNELS.MCP_OAUTH_CANCEL, handleCancel);

  return () => {
    for (const id of Array.from(pendingListeners.keys())) {
      disposeListener(id);
    }
    ipcMain.removeHandler(IPC_CHANNELS.MCP_OAUTH_LISTEN);
    ipcMain.removeHandler(IPC_CHANNELS.MCP_OAUTH_WAIT);
    ipcMain.removeHandler(IPC_CHANNELS.MCP_OAUTH_CANCEL);
  };
}
