// WebSocket Transport — Web Implementation
// Communicates with the gateway via WebSocket with automatic reconnection.

import type {
  Transport,
  TransportConfig,
  WsTransportConfig,
  ConnectionState,
  GatewayEventName,
  GatewayEventMap,
  RequestId,
  ReconnectPolicy,
} from './transport.js';

// ============================================================================
// Default Reconnection Policy
// ============================================================================

const DEFAULT_RECONNECT_POLICY: Required<ReconnectPolicy> = {
  maxAttempts: 0, // infinite
  baseDelay: 1000,
  maxDelay: 30000,
  jitter: 0.2,
};

// ============================================================================
// WebSocket Transport
// ============================================================================

export class WsTransport implements Transport {
  readonly #config: WsTransportConfig & { reconnect: Required<ReconnectPolicy>; heartbeatInterval: number; connectTimeout: number };
  #state: ConnectionState = 'disconnected';
  #ws: WebSocket | null = null;
  #eventHandlers = new Map<GatewayEventName, Set<(payload: unknown) => void>>();
  #serverRequestHandlers = new Map<string, (params: unknown) => Promise<unknown>>();
  #pendingCalls = new Map<RequestId, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  #reconnectAttempts = 0;
  #reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  #heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  #connectTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  #messageId = 0;

  constructor(config: WsTransportConfig) {
    this.#config = {
      ...config,
      reconnect: { ...DEFAULT_RECONNECT_POLICY, ...config.reconnect },
      heartbeatInterval: config.heartbeatInterval ?? 30000,
      connectTimeout: config.connectTimeout ?? 10000,
    } as WsTransportConfig & { reconnect: Required<ReconnectPolicy>; heartbeatInterval: number; connectTimeout: number };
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
    this.#reconnectAttempts = 0;

    return new Promise((resolve, reject) => {
      try {
        this.#ws = new WebSocket(this.#config.url);
        this.#ws.binaryType = 'arraybuffer';

        this.#connectTimeoutTimer = setTimeout(() => {
          this.#ws?.close();
          reject(new Error('Connection timeout'));
        }, this.#config.connectTimeout);

        this.#ws.onopen = () => {
          if (this.#connectTimeoutTimer) {
            clearTimeout(this.#connectTimeoutTimer);
            this.#connectTimeoutTimer = null;
          }

          // Send authentication if token provided
          if (this.#config.token) {
            this.#ws!.send(JSON.stringify({
              jsonrpc: '2.0',
              method: 'auth',
              params: { token: this.#config.token },
              id: this.#nextMessageId(),
            }));
          }

          this.#startHeartbeat();
          this.#setState('connected');
          this.#reconnectAttempts = 0;
          resolve();
        };

        this.#ws.onmessage = (event) => {
          this.#handleMessage(event.data);
        };

        this.#ws.onerror = (error) => {
          console.error('[WsTransport] WebSocket error:', error);
        };

        this.#ws.onclose = (event) => {
          this.#cleanup();
          if (this.#state !== 'disconnected') {
            this.#scheduleReconnect();
          }
        };
      } catch (error) {
        this.#setState('failed');
        reject(error);
      }
    });
  }

  async disconnect(): Promise<void> {
    this.#cancelReconnect();
    this.#cleanup();

    if (this.#ws && this.#ws.readyState === WebSocket.OPEN) {
      this.#ws.close(1000, 'Client disconnect');
    }

    this.#ws = null;
    this.#setState('disconnected');
  }

  async call<M extends string, P, R>(method: M, params: P): Promise<R> {
    if (this.#state !== 'connected') {
      throw new Error(`Transport not connected (state: ${this.#state})`);
    }

    const requestId = this.#nextRequestId();
    const request = {
      jsonrpc: '2.0' as const,
      id: requestId,
      method,
      params,
    };

    return new Promise((resolve, reject) => {
      this.#pendingCalls.set(requestId, { resolve: resolve as (value: unknown) => void, reject });

      this.#ws!.send(JSON.stringify(request));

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

    const request = {
      jsonrpc: '2.0' as const,
      method,
      params,
    };

    this.#ws!.send(JSON.stringify(request));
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

  #handleMessage(data: unknown): void {
    let message: unknown;

    try {
      if (data instanceof ArrayBuffer) {
        const decoder = new TextDecoder();
        message = JSON.parse(decoder.decode(data));
      } else if (typeof data === 'string') {
        message = JSON.parse(data);
      } else {
        message = data;
      }
    } catch (error) {
      console.error('[WsTransport] Failed to parse message:', error);
      return;
    }

    const msg = message as { id?: RequestId; method?: string; result?: unknown; error?: { code: number; message: string }; params?: unknown };

    // Response to our call
    if (msg.id !== undefined && this.#pendingCalls.has(msg.id)) {
      this.#handleResponse({ ...msg, id: msg.id });
    }
    // Server request (approval, clarify, etc.)
    else if (msg.method !== undefined && this.#serverRequestHandlers.has(msg.method)) {
      this.#handleServerRequest({ ...msg, method: msg.method, params: msg.params ?? {} });
    }
    // Event notification
    else if (msg.method !== undefined && msg.method.startsWith('event.')) {
      this.#handleEvent(msg.method.slice(6) as GatewayEventName, msg.params);
    }
    // Generic event (some gateways send events as method: 'event', params: { name, payload })
    else if (msg.method === 'event' && msg.params) {
      const eventMsg = msg.params as { name: GatewayEventName; payload: unknown };
      this.#handleEvent(eventMsg.name, eventMsg.payload);
    }
  }

  #handleResponse(msg: { id: RequestId; result?: unknown; error?: { code: number; message: string } }): void {
    const pending = this.#pendingCalls.get(msg.id);

    if (!pending) {
      console.warn(`[WsTransport] Received response for unknown request: ${msg.id}`);
      return;
    }

    this.#pendingCalls.delete(msg.id);

    if (msg.error) {
      pending.reject(new Error(`RPC Error ${msg.error.code}: ${msg.error.message}`));
    } else {
      pending.resolve(msg.result);
    }
  }

  #handleEvent(name: GatewayEventName, payload: unknown): void {
    const handlers = this.#eventHandlers.get(name);

    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(payload);
        } catch (error) {
          console.error(`[WsTransport] Event handler error for ${name}:`, error);
        }
      }
    }

    this.#config.onEvent?.(name, payload as never);
  }

  async #handleServerRequest(msg: { method: string; params: unknown; id?: RequestId }): Promise<void> {
    const handler = this.#serverRequestHandlers.get(msg.method);

    if (!handler) {
      console.warn(`[WsTransport] No handler for server request: ${msg.method}`);
      return;
    }

    try {
      const result = await handler(msg.params);

      if (msg.id !== undefined && this.#ws?.readyState === WebSocket.OPEN) {
        this.#ws.send(JSON.stringify({
          jsonrpc: '2.0',
          id: msg.id,
          result,
        }));
      }
    } catch (error) {
      if (msg.id !== undefined && this.#ws?.readyState === WebSocket.OPEN) {
        this.#ws.send(JSON.stringify({
          jsonrpc: '2.0',
          id: msg.id,
          error: {
            code: -32603,
            message: error instanceof Error ? error.message : 'Internal error',
          },
        }));
      }
    }
  }

  #startHeartbeat(): void {
    this.#heartbeatTimer = setInterval(() => {
      if (this.#ws?.readyState === WebSocket.OPEN) {
        this.#ws.send(JSON.stringify({
          jsonrpc: '2.0',
          method: 'ping',
          id: this.#nextMessageId(),
        }));
      }
    }, this.#config.heartbeatInterval);
  }

  #scheduleReconnect(): void {
    this.#cancelReconnect();

    const { maxAttempts, baseDelay, maxDelay, jitter } = this.#config.reconnect;

    if (maxAttempts > 0 && this.#reconnectAttempts >= maxAttempts) {
      this.#setState('failed');
      return;
    }

    this.#setState('reconnecting');

    const delay = Math.min(
      baseDelay * Math.pow(2, this.#reconnectAttempts) * (1 + Math.random() * jitter * 2 - jitter),
      maxDelay
    );

    this.#reconnectTimer = setTimeout(() => {
      this.#reconnectAttempts++;
      this.connect().catch(() => {
        // Reconnect will be scheduled again in onclose
      });
    }, delay);
  }

  #cancelReconnect(): void {
    if (this.#reconnectTimer) {
      clearTimeout(this.#reconnectTimer);
      this.#reconnectTimer = null;
    }
  }

  #cleanup(): void {
    this.#cancelReconnect();

    if (this.#heartbeatTimer) {
      clearInterval(this.#heartbeatTimer);
      this.#heartbeatTimer = null;
    }

    if (this.#connectTimeoutTimer) {
      clearTimeout(this.#connectTimeoutTimer);
      this.#connectTimeoutTimer = null;
    }

    // Reject pending calls
    for (const [, { reject }] of this.#pendingCalls) {
      reject(new Error('Transport disconnected'));
    }
    this.#pendingCalls.clear();
  }

  #nextRequestId(): RequestId {
    return `req_${Date.now()}_${++this.#messageId}_${Math.random().toString(36).slice(2, 8)}` as RequestId;
  }

  #nextMessageId(): string {
    return `msg_${++this.#messageId}`;
  }
}