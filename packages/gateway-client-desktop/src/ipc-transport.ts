// IPC Transport — Desktop (Electron) Implementation
// Communicates with the gateway via Electron's contextBridge/ipcRenderer.
// Uses the minimal DesktopApi exposed by the preload script.

import type {
  Transport,
  TransportConfig,
  ConnectionState,
  GatewayEventName,
  GatewayEventMap,
  RequestId,
} from '@zavorth/gateway-client-core/transport.js';

// ============================================================================
// Desktop API Interface (matches preload.ts)
// ============================================================================

interface DesktopApi {
  readonly platform: string;
  readonly version: string;
  readonly ipcInvoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
  readonly ipcSend: (channel: string, ...args: unknown[]) => Promise<void>;
  readonly ipcOn: (channel: string, listener: (...args: unknown[]) => void) => () => void;
  readonly ipcOff: (channel: string, listener: (...args: unknown[]) => void) => void;
}

// ============================================================================
// IPC Channel Names
// ============================================================================

const IPC_CHANNELS = {
  CALL: 'gateway:call',
  NOTIFY: 'gateway:notify',
  EVENT: 'gateway:event',
  SERVER_REQUEST: 'gateway:server-request',
  STATE_CHANGE: 'gateway:state-change',
  CONNECT: 'gateway:connect',
  DISCONNECT: 'gateway:disconnect',
} as const;

// ============================================================================
// IPC Transport
// ============================================================================

export class IpcTransport implements Transport {
  readonly #config: TransportConfig;
  #state: ConnectionState = 'disconnected';
  #eventHandlers = new Map<GatewayEventName, Set<(payload: unknown) => void>>();
  #serverRequestHandlers = new Map<string, (params: unknown) => Promise<unknown>>();
  #pendingCalls = new Map<RequestId, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  #responseListener: ((...args: unknown[]) => void) | null = null;
  #eventListener: ((...args: unknown[]) => void) | null = null;
  #serverRequestListener: ((...args: unknown[]) => void) | null = null;

  constructor(config: TransportConfig) {
    this.#config = config;
  }

  get state(): ConnectionState {
    return this.#state;
  }

  #setState(state: ConnectionState): void {
    if (this.#state !== state) {
      this.#state = state;
      this.#config.onStateChange?.(state);
    }
  }

  async connect(): Promise<void> {
    if (this.#state === 'connected' || this.#state === 'connecting') {
      return;
    }

    this.#setState('connecting');

    // Verify we're in an Electron renderer with the preload bridge
    const api = this.#getDesktopApi();
    if (!api) {
      throw new Error('IpcTransport requires Electron renderer with zavorthDesktop bridge');
    }

    // Set up separate listeners for each channel
    this.#responseListener = (...args: unknown[]) => this.#handleIpcMessage('gateway:response', args);
    this.#eventListener = (...args: unknown[]) => this.#handleIpcMessage('gateway:event', args);
    this.#serverRequestListener = (...args: unknown[]) => this.#handleIpcMessage('gateway:server-request', args);

    api.ipcOn('gateway:response', this.#responseListener);
    api.ipcOn('gateway:event', this.#eventListener);
    api.ipcOn('gateway:server-request', this.#serverRequestListener);

    try {
      // Request connection to gateway
      await api.ipcInvoke('gateway:connect', {
        clientId: this.#config.clientId,
      });

      this.#setState('connected');
    } catch (error) {
      this.#setState('failed');
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (this.#state === 'disconnected') {
      return;
    }

    const api = this.#getDesktopApi();
    if (!api) return;

    // Remove listeners
    if (this.#responseListener) {
      api.ipcOff('gateway:response', this.#responseListener);
      this.#responseListener = null;
    }
    if (this.#eventListener) {
      api.ipcOff('gateway:event', this.#eventListener);
      this.#eventListener = null;
    }
    if (this.#serverRequestListener) {
      api.ipcOff('gateway:server-request', this.#serverRequestListener);
      this.#serverRequestListener = null;
    }

    // Reject all pending calls
    for (const [, { reject }] of this.#pendingCalls) {
      reject(new Error('Transport disconnected'));
    }
    this.#pendingCalls.clear();

    // Notify main process
    try {
      await api.ipcInvoke('gateway:disconnect', {});
    } catch {
      // Ignore errors on disconnect
    }

    this.#setState('disconnected');
  }

  async call<M extends string, P, R>(method: M, params: P): Promise<R> {
    if (this.#state !== 'connected') {
      throw new Error(`Transport not connected (state: ${this.#state})`);
    }

    const requestId = this.#generateRequestId();
    const request = {
      jsonrpc: '2.0' as const,
      id: requestId,
      method,
      params,
    };

    return new Promise((resolve, reject) => {
      this.#pendingCalls.set(requestId, { resolve: resolve as (value: unknown) => void, reject });

      const api = this.#getDesktopApi();
      if (!api) {
        reject(new Error('Desktop API not available'));
        return;
      }
      api.ipcSend('gateway:call', request).catch(reject);

      // Timeout after 60 seconds
      setTimeout(() => {
        if (this.#pendingCalls.has(requestId)) {
          this.#pendingCalls.delete(requestId);
          reject(new Error(`Request timeout: ${method}`));
        }
      }, 60_000);
    });
  }

  async notify(method: string, params: unknown): Promise<void> {
    if (this.#state !== 'connected') {
      throw new Error(`Transport not connected (state: ${this.#state})`);
    }

    const api = this.#getDesktopApi();
    if (!api) throw new Error('Desktop API not available');

    const request = {
      jsonrpc: '2.0' as const,
      method,
      params,
    };

    await api.ipcSend('gateway:notify', request);
  }

  on(name: GatewayEventName, handler: (payload: unknown) => void): () => void {
    if (!this.#eventHandlers.has(name)) {
      this.#eventHandlers.set(name, new Set());
    }
    this.#eventHandlers.get(name)!.add(handler);

    return () => {
      this.#eventHandlers.get(name)?.delete(handler);
    };
  }

  onServerRequest(
    method: string,
    handler: (params: unknown) => Promise<unknown>
  ): () => void {
    this.#serverRequestHandlers.set(method, handler);
    return () => {
      this.#serverRequestHandlers.delete(method);
    };
  }

  #handleIpcMessage(channel: string, args: unknown[]): void {
    const [message] = args;

    if (channel === 'gateway:response') {
      this.#handleResponse(message);
    } else if (channel === 'gateway:event') {
      this.#handleEvent(message);
    } else if (channel === 'gateway:server-request') {
      this.#handleServerRequest(message);
    }
  }

  #handleResponse(message: unknown): void {
    const response = message as { id: RequestId; result?: unknown; error?: { code: number; message: string; data?: unknown } };
    const pending = this.#pendingCalls.get(response.id);

    if (!pending) {
      console.warn(`[IpcTransport] Received response for unknown request: ${response.id}`);
      return;
    }

    this.#pendingCalls.delete(response.id);

    if (response.error) {
      pending.reject(new Error(`RPC Error ${response.error.code}: ${response.error.message}`));
    } else {
      pending.resolve(response.result);
    }
  }

  #handleEvent(message: unknown): void {
    const event = message as { name: GatewayEventName; payload: unknown };
    const handlers = this.#eventHandlers.get(event.name);

    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(event.payload);
        } catch (error) {
          console.error(`[IpcTransport] Event handler error for ${event.name}:`, error);
        }
      }
    }

    // Also call the generic onEvent callback
    this.#config.onEvent?.(event.name, event.payload as never);
  }

  async #handleServerRequest(message: unknown): Promise<void> {
    const request = message as {
      requestId: RequestId;
      method: string;
      params: unknown;
    };

    const handler = this.#serverRequestHandlers.get(request.method);

    if (!handler) {
      console.warn(`[IpcTransport] No handler for server request: ${request.method}`);
      return;
    }

    const api = this.#getDesktopApi();
    if (!api) return;

    try {
      const result = await handler(request.params);
      await api.ipcSend('gateway:server-response', {
        requestId: request.requestId,
        result,
      });
    } catch (error) {
      await api.ipcSend('gateway:server-response', {
        requestId: request.requestId,
        error: {
          code: -32603,
          message: error instanceof Error ? error.message : 'Internal error',
        },
      });
    }
  }

  #getDesktopApi(): DesktopApi | null {
    if (typeof window === 'undefined') return null;
    return (window as unknown as { zavorthDesktop?: DesktopApi }).zavorthDesktop ?? null;
  }

  #generateRequestId(): RequestId {
    return `req_${Date.now()}_${Math.random().toString(36).slice(2, 11)}` as RequestId;
  }
}