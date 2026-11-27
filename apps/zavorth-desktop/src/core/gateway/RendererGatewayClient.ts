// Gateway Client — Renderer (Electron) Implementation
// Communicates with the gateway via the main process IPC bridge.

import type {
  Transport,
  TransportConfig,
  ConnectionState,
  GatewayClient,
  GatewayReadyPayload,
  GatewayCapabilitiesResult,
  SessionId,
  SessionCreateResult,
  SessionHistoryResult,
  SessionSendResult,
  SessionRewindResult,
  AgentSummary,
  GroupCreateResult,
  GroupSummary,
  GroupListResult,
  McpCatalogResult,
  McpServerSummary,
  ApprovalListResult,
  ApprovalResolveResult,
  McpCostEstimate,
  McpCostCapLimits,
  SpendApprovalRequest,
  SpendApprovalResponse,
  GatewayEventName,
  GatewayEventMap,
  ServerRequestMap,
  ServerRequestMethod,
  RequestId,
} from '@zavorth/gateway-client-core';

import type {
  SessionCreateParams,
  SessionListParams,
  SessionHistoryParams,
  SessionSendParams,
  SessionCloseParams,
  SessionDeleteParams,
  SessionRewindParams,
  AgentListParams,
  GroupCreateParams,
  GroupListParams,
  GroupSetLeaderParams,
  GroupUpdateParams,
  GroupDeleteParams,
  McpCatalogParams,
  McpServersAddParams,
  McpServersTestParams,
  ApprovalListParams,
  ApprovalResolveParams,
} from '@zavorth/gateway-client-core';

// ============================================================================
// Type for window.zavorthDesktop (defined in preload.ts)
// ============================================================================

interface ZavorthDesktopApi {
  readonly platform: string;
  readonly version: string;
  ipcInvoke(channel: string, ...args: unknown[]): Promise<unknown>;
  ipcSend(channel: string, ...args: unknown[]): Promise<void>;
  ipcOn(channel: string, listener: (...args: unknown[]) => void): () => void;
  ipcOff(channel: string, listener: (...args: unknown[]) => void): void;
}

// Access via type assertion since preload.ts defines it on window
const getDesktopApi = (): ZavorthDesktopApi | null => {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { zavorthDesktop?: ZavorthDesktopApi }).zavorthDesktop ?? null;
};

// ============================================================================
// IPC Transport for Renderer
// ============================================================================

function normalizeTransportEventPayload(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return payload;
  }
  const record = payload as Record<string, unknown>;
  if (typeof record.sessionId !== 'string' && typeof record.session_id === 'string') {
    const { session_id: sessionId, ...rest } = record;
    return { ...rest, sessionId };
  }
  return payload;
}

class RendererIpcTransport implements Transport {
  readonly #config: TransportConfig;
  #state: ConnectionState = 'disconnected';
  #eventHandlers = new Map<GatewayEventName, Set<(payload: unknown) => void>>();
  #serverRequestHandlers = new Map<string, (params: unknown) => Promise<unknown>>();
  #pendingCalls = new Map<RequestId, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  #messageListener: ((...args: unknown[]) => void) | null = null;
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
    const api = getDesktopApi();
    if (typeof window === 'undefined' || !api) {
      throw new Error('RendererIpcTransport requires Electron renderer with zavorthDesktop bridge');
    }

    // Set up message listener for responses and events
    this.#messageListener = (...args: unknown[]) => {
      // args[0] is the message payload, we need to know which channel it came from
      // Since we register separate listeners per channel, we'll handle this differently
      // For now, we'll use a wrapper that captures the channel
    };

    // We need separate listeners for each channel to know which channel the message came from
    this.#responseListener = (...args: unknown[]) => this.#handleIpcMessage('gateway:response', args);
    this.#eventListener = (...args: unknown[]) => this.#handleIpcMessage('gateway:event', args);
    this.#serverRequestListener = (...args: unknown[]) => this.#handleIpcMessage('gateway:server-request', args);

    api.ipcOn('gateway:response', this.#responseListener);
    api.ipcOn('gateway:event', this.#eventListener);
    api.ipcOn('gateway:server-request', this.#serverRequestListener);

    try {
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

    const api = getDesktopApi();
    if (api) {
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
    }

    for (const [, { reject }] of this.#pendingCalls) {
      reject(new Error('Transport disconnected'));
    }
    this.#pendingCalls.clear();

    if (api) {
      try {
        await api.ipcInvoke('gateway:disconnect');
      } catch {
        // Ignore errors on disconnect
      }
    }

    this.#setState('disconnected');
  }

  async call<M extends string, P, R>(method: M, params: P): Promise<R> {
    if (this.#state !== 'connected') {
      throw new Error(`Transport not connected (state: ${this.#state})`);
    }

    const api = getDesktopApi();
    if (!api) throw new Error('Desktop API not available');

    const requestId = this.#generateRequestId();
    const request = {
      jsonrpc: '2.0' as const,
      id: requestId,
      method,
      params,
    };

    let timeout: ReturnType<typeof setTimeout> | undefined;
    return new Promise((resolve, reject) => {
      this.#pendingCalls.set(requestId, { resolve: resolve as (value: unknown) => void, reject });
      timeout = setTimeout(() => {
        if (this.#pendingCalls.has(requestId)) {
          this.#pendingCalls.delete(requestId);
          reject(new Error(`Request timeout: ${method}`));
        }
      }, 60_000);

      api.ipcInvoke('gateway:call', request)
        .then((result) => {
          this.#pendingCalls.delete(requestId);
          resolve(result as R);
        })
        .catch((error: unknown) => {
          this.#pendingCalls.delete(requestId);
          reject(error instanceof Error ? error : new Error(`Gateway request failed: ${method}`));
        })
        .finally(() => {
          if (timeout) clearTimeout(timeout);
        });
    });
  }

  async notify(method: string, params: unknown): Promise<void> {
    if (this.#state !== 'connected') {
      throw new Error(`Transport not connected (state: ${this.#state})`);
    }

    const api = getDesktopApi();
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
    method: ServerRequestMethod,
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
      console.warn(`[RendererIpcTransport] Received response for unknown request: ${response.id}`);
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
    const normalizedPayload = normalizeTransportEventPayload(event.payload);
    const handlers = this.#eventHandlers.get(event.name);

    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(normalizedPayload);
        } catch (error) {
          console.error(`[RendererIpcTransport] Event handler error for ${event.name}:`, error);
        }
      }
    }

    this.#config.onEvent?.(event.name, event.payload as never);
  }

  async #handleServerRequest(message: unknown): Promise<void> {
    const request = message as {
      requestId: RequestId;
      method: string;
      params: unknown;
    };

    const handler = this.#serverRequestHandlers.get(request.method)
      ?? (this.#config.onServerRequest
        ? (params: unknown) => this.#config.onServerRequest!(request.method as ServerRequestMethod, params)
        : undefined);

    if (!handler) {
      console.warn(`[RendererIpcTransport] No handler for server request: ${request.method}`);
      return;
    }

    const api = getDesktopApi();
    if (!api) return;

    try {
      const result = await handler(request.params);
      await api.ipcInvoke('gateway:server-response', {
        requestId: request.requestId,
        result,
      });
    } catch (error) {
      await api.ipcInvoke('gateway:server-response', {
        requestId: request.requestId,
        error: {
          code: -32603,
          message: error instanceof Error ? error.message : 'Internal error',
        },
      });
    }
  }

  #generateRequestId(): RequestId {
    return `req_${Date.now()}_${Math.random().toString(36).slice(2, 11)}` as RequestId;
  }
}

// ============================================================================
// Gateway Client Factory for Renderer
// ============================================================================

let rendererGatewayClient: GatewayClient | null = null;

export function getRendererGatewayClient(): GatewayClient | null {
  return rendererGatewayClient;
}

export function setRendererGatewayClient(client: GatewayClient | null): void {
  rendererGatewayClient = client;
}

export async function initializeRendererGatewayClient(config?: Partial<TransportConfig>): Promise<GatewayClient> {
  if (rendererGatewayClient) {
    return rendererGatewayClient;
  }

  const { createGatewayClient, WsTransport } = await import('@zavorth/gateway-client-core');

  // Electron talks to the gateway through the main process; the same renderer
  // in a browser speaks to the control socket directly — web IS the desktop.
  const desktopApi = getDesktopApi();
  const transport: Transport = desktopApi
    ? new RendererIpcTransport({
        clientId: `zavorth-renderer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        onStateChange: config?.onStateChange,
        onEvent: config?.onEvent,
        onServerRequest: config?.onServerRequest,
      })
    : new WsTransport({
        clientId: `zavorth-browser-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        url: resolveBrowserGatewayUrl(),
        token: resolveBrowserGatewayToken(),
        httpBaseUrl: new URL(resolveBrowserGatewayUrl().replace(/^ws/, 'http')).origin,
        onStateChange: config?.onStateChange,
        onEvent: config?.onEvent,
        onServerRequest: config?.onServerRequest,
      });

  rendererGatewayClient = createGatewayClient(transport);

  await rendererGatewayClient.connect();

  return rendererGatewayClient;
}

function readViteEnv(name: string): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return String(env?.[name] ?? '').trim();
}

function resolveBrowserGatewayUrl(): string {
  return (
    readViteEnv('VITE_ZAVORTH_GATEWAY_URL') ||
    'ws://127.0.0.1:3000/api/domain/surface/web/gateway/ws'
  );
}

function resolveBrowserGatewayToken(): string {
  return readViteEnv('VITE_ZAVORTH_GATEWAY_TOKEN');
}

export async function disconnectRendererGatewayClient(): Promise<void> {
  if (rendererGatewayClient) {
    await rendererGatewayClient.disconnect();
    rendererGatewayClient = null;
  }
}