// WebSocket Transport — Universal Implementation (Node.js + Browser)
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
import { GatewayCallError } from './errors.js';

// Import WebSocket - in Node.js from 'ws', in browser it's global
// We use dynamic import to handle both environments

// WebSocket readyState constants
const WS_CONNECTING = 0;
const WS_OPEN = 1;
const WS_CLOSING = 2;
const WS_CLOSED = 3;

// Using 'any' for WebSocket constructor to avoid type complexity
// The actual WebSocket API is compatible between Node.js 'ws' and browser WebSocket
let WebSocketImpl: any = null;

async function getWebSocket(): Promise<any> {
  if (WebSocketImpl) return WebSocketImpl;

  // Check if we're in browser (WebSocket is global)
  if (typeof globalThis !== 'undefined' && typeof globalThis.WebSocket !== 'undefined') {
    WebSocketImpl = globalThis.WebSocket;
    return WebSocketImpl;
  }

  // In Node.js, import from 'ws'
  // @ts-ignore ws is dynamically imported in Node environment
  const ws = await import('ws');
  WebSocketImpl = ws.default || ws;
  return WebSocketImpl;
}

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
  #ws: any | null = null;
  #eventHandlers = new Map<GatewayEventName, Set<(payload: unknown) => void>>();
  #seenToolCalls = new Set<string>();
  #serverRequestHandlers = new Map<string, (params: unknown) => Promise<unknown>>();
  #pendingCalls = new Map<RequestId, {
    resolve: (value: unknown) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();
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
      // Browsers mint the upgrade ticket before connecting, and a loaded host
      // answers the handshake slowly; 10s produced false timeouts on healthy
      // gateways. The timer only guards a genuinely dead endpoint.
      connectTimeout: config.connectTimeout ?? 30000,
    } as WsTransportConfig & { reconnect: Required<ReconnectPolicy>; heartbeatInterval: number; connectTimeout: number };
  }

  get state(): ConnectionState {
    return this.#state;
  }

  #isBrowser(): boolean {
    return typeof window !== 'undefined';
  }

  /** Mints a single-use upgrade ticket in browsers, where headers are impossible. */
  async #resolveConnectUrl(): Promise<string> {
    const base = this.#config.url;
    if (!this.#config.token || !this.#isBrowser()) {
      return base;
    }
    const httpBase = (this.#config.httpBaseUrl ?? new URL(base.replace(/^ws/, 'http')).origin).replace(/\/+$/, '');
    try {
      const response = await fetch(`${httpBase}/api/auth/ticket`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.#config.token}` },
      });
      if (!response.ok) {
        console.error('[WsTransport] Upgrade ticket rejected:', response.status);
        return base;
      }
      const body = (await response.json()) as { ticket?: string };
      if (!body.ticket) {
        return base;
      }
      const url = new URL(base);
      url.searchParams.set('ticket', body.ticket);
      return url.toString();
    } catch (error) {
      console.error('[WsTransport] Upgrade ticket request failed:', error);
      return base;
    }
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

    const WebSocket = await getWebSocket();
    const connectUrl = await this.#resolveConnectUrl();

    return new Promise((resolve, reject) => {
      try {
        // Browsers cannot set WebSocket headers, so the token travels as a
        // single-use upgrade ticket minted over HTTP; Node/Electron sends the
        // Authorization header directly.
        const extraHeaders = this.#config.extraHeaders ? { ...this.#config.extraHeaders } : {};
        const wsOptions = this.#isBrowser()
          ? undefined
          : this.#config.token || Object.keys(extraHeaders).length > 0
            ? {
                headers: {
                  ...(this.#config.token ? { Authorization: `Bearer ${this.#config.token}` } : {}),
                  ...extraHeaders,
                },
              }
            : undefined;
        this.#ws = wsOptions ? new WebSocket(connectUrl, wsOptions) : new WebSocket(connectUrl);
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

        this.#ws.onmessage = (event: MessageEvent) => {
          this.#handleMessage(event.data);
        };

        this.#ws.onerror = (error: Event) => {
          console.error('[WsTransport] WebSocket error:', error);
        };

        this.#ws.onclose = (event: CloseEvent) => {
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

    if (this.#ws && this.#ws.readyState === WS_OPEN) {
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
      // The timeout only guards a call the gateway never answers; it is
      // cleared as soon as the answer arrives, so an answered call leaves no
      // timer behind.
      const timeoutMs =
        method === 'chat.send' || method === 'agent.run'
          ? 420_000
          : method === 'session.create'
            ? 120_000
            : 60_000;
      const timer = setTimeout(() => {
        if (this.#pendingCalls.has(requestId)) {
          this.#pendingCalls.delete(requestId);
          reject(new Error(`Request timeout: ${method}`));
        }
      }, timeoutMs);

      this.#pendingCalls.set(requestId, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });

      this.#ws!.send(JSON.stringify(request));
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
    // Gateway control socket frames ({type: 'ready'|'runtime'|'hydrate'|'event'|...})
    else if (typeof (msg as { type?: unknown }).type === 'string') {
      this.#handleControlFrame(msg as unknown as Record<string, unknown>);
    }
    // Event notification
    else if (msg.method !== undefined && msg.method.startsWith('event.')) {
      this.#handleEvent(msg.method.slice(6) as GatewayEventName, msg.params);
    }
    // Generic event (some gateways send events as method: 'event', params: { name|type, payload })
    else if (msg.method === 'event' && msg.params) {
      const eventMsg = msg.params as { name?: GatewayEventName; type?: GatewayEventName; payload: unknown };
      this.#handleEvent(eventMsg.name ?? eventMsg.type ?? ('error' as GatewayEventName), eventMsg.payload);
    }
  }

  /**
   * Translates the control socket's canonical frames into the named event hub:
   * ready/runtime/hydrate become lifecycle events, and the realtime envelope
   * ({type:'event', event:{type:'message'|'tool'|'permission'|...}}) becomes the
   * message/tool/permission events the desktop stores consume.
   */
  #handleControlFrame(frame: Record<string, unknown>): void {
    const frameType = String(frame.type || '');
    if (frameType === 'heartbeat') {
      return;
    }
    if (frameType === 'ready') {
      this.#handleEvent('gateway.ready', frame);
      return;
    }
    if (frameType === 'runtime') {
      this.#handleEvent('session.runtime', { sessionId: frame.sessionId, payload: frame.payload });
      return;
    }
    if (frameType === 'hydrate') {
      this.#handleEvent('session.snapshot', {
        sessionId: frame.sessionId,
        replayMode: frame.replayMode,
        state: frame.state,
      });
      return;
    }
    if (frameType !== 'event') {
      return;
    }

    const envelope = frame.event as
      | { id?: string; type?: string; kind?: string; payload?: Record<string, unknown> }
      | undefined;
    const eventType = String(envelope?.type || '');
    const payload = (envelope?.payload ?? {}) as Record<string, unknown>;
    const sessionId = String(frame.sessionId ?? payload.sessionId ?? '');

    switch (eventType) {
      case 'message': {
        const message = payload as { id?: string; content?: string; role?: string };
        this.#handleEvent('message.complete', {
          sessionId,
          rowId: String(message.id ?? envelope?.id ?? ''),
          text: String(message.content ?? ''),
          role: message.role ?? 'assistant',
          outcome: 'success',
        });
        return;
      }
      case 'tool': {
        const toolRun = payload as { id?: string; name?: string; result?: unknown; summary?: string };
        const callId = String(toolRun.id ?? '');
        if (callId && !this.#seenToolCalls.has(callId)) {
          this.#seenToolCalls.add(callId);
          this.#handleEvent('tool.start', {
            sessionId,
            callId,
            name: String(toolRun.name ?? ''),
            args: {},
          });
        }
        this.#handleEvent('tool.complete', {
          sessionId,
          callId,
          name: String(toolRun.name ?? ''),
          result: toolRun.result ?? null,
          summary: toolRun.summary ?? null,
        });
        return;
      }
      case 'permission':
        this.#handleEvent('permission.request', { sessionId, permission: payload });
        return;
      case 'task':
        this.#handleEvent('task.update', { sessionId, task: payload });
        return;
      case 'workflow':
        this.#handleEvent('workflow.update', { sessionId, workflow: payload });
        return;
      case 'agent-stream':
        this.#handleEvent('agent.stream', { sessionId, stream: payload });
        return;
      case 'snapshot':
        this.#handleEvent('session.snapshot', { sessionId, snapshot: payload });
        return;
      default:
        return;
    }
  }

  #handleResponse(msg: { id: RequestId; result?: unknown; error?: { code: number | string; message: string } }): void {
    const pending = this.#pendingCalls.get(msg.id);

    if (!pending) {
      console.warn(`[WsTransport] Received response for unknown request: ${msg.id}`);
      return;
    }

    this.#pendingCalls.delete(msg.id);
    clearTimeout(pending.timer);

    if (msg.error) {
      // The code travels with the error: the host's message may name rooms and
      // internal paths, and the surface needs the code to explain the failure
      // in the operator's language.
      pending.reject(new GatewayCallError(String(msg.error.code), msg.error.message));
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

      if (msg.id !== undefined && this.#ws?.readyState === WS_OPEN) {
        this.#ws.send(JSON.stringify({
          jsonrpc: '2.0',
          id: msg.id,
          result,
        }));
      }
    } catch (error) {
      if (msg.id !== undefined && this.#ws?.readyState === WS_OPEN) {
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
    for (const [, { reject, timer }] of this.#pendingCalls) {
      clearTimeout(timer);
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