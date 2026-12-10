/**
 * WebSocketGatewayTransport — Transport WebSocket para Gateway Control Socket.
 *
 * Usado por: Web Console, Desktop (Renderer), Mobile WebView, qualquer browser.
 * Fala JSON-RPC sobre WebSocket nativo com reconnection automático.
 */
import type { GatewayTransportAdapter, TransportCapabilities, GatewayEvent, GatewayEventKind } from '@zavorth/domain/gateway/contracts/GatewayControlProtocol.js';
import { logger } from '../../../../logger.js';

export interface WebSocketGatewayTransportOptions {
  url: string;
  getToken: () => Promise<string> | string;
  protocols?: string[];
  reconnect?: {
    maxAttempts?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
  };
  onEvent?: (event: GatewayEvent) => void;
}

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
};

export class WebSocketGatewayTransport implements GatewayTransportAdapter {
  readonly transportType = 'websocket';
  readonly capabilities: TransportCapabilities = {
    streaming: true,
    bidirectional: true,
    persistent: true,
    auth: 'ticket',
  };

  private ws: WebSocket | null = null;
  private readonly url: string;
  private readonly getToken: () => Promise<string> | string;
  private readonly protocols?: string[];
  private readonly reconnectOptions: Required<NonNullable<WebSocketGatewayTransportOptions['reconnect']>>;
  private readonly pendingRequests = new Map<string, PendingRequest>();
  private readonly eventHandlers = new Map<GatewayEventKind | '*', Set<(event: GatewayEvent) => void>>();
  private readonly connectionListeners = new Set<(connected: boolean) => void>();
  private connected = false;
  private connecting = false;
  private reconnectAttempt = 0;
  private requestId = 0;
  private closed = false;

  constructor(options: WebSocketGatewayTransportOptions) {
    this.url = options.url;
    this.getToken = options.getToken;
    this.protocols = options.protocols;
    this.reconnectOptions = {
      maxAttempts: options.reconnect?.maxAttempts ?? 10,
      baseDelayMs: options.reconnect?.baseDelayMs ?? 1000,
      maxDelayMs: options.reconnect?.maxDelayMs ?? 30000,
    };
    if (options.onEvent) {
      this.on('*', options.onEvent);
    }
  }

  // ==========================================
  // GatewayTransportAdapter Implementation
  // ==========================================

  async call<T>(method: string, params?: Record<string, unknown>): Promise<T> {
    if (!this.connected) {
      await this.connect();
    }
    if (!this.connected) {
      throw new Error('WebSocket not connected');
    }

    const id = `${Date.now()}-${++this.requestId}`;
    const timeoutMs = 30000;

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error(`Timeout calling ${method}`));
      }, timeoutMs);

      this.pendingRequests.set(id, { resolve: resolve as (v: unknown) => void, reject, timeout });

      const message = JSON.stringify({ id, method, params: params ?? {} });
      this.ws!.send(message);
    });
  }

  notify(method: string, params?: Record<string, unknown>): void {
    if (!this.connected || !this.ws) return;
    const message = JSON.stringify({ method, params: params ?? {} });
    this.ws.send(message);
  }

  subscribe(channel: string, handler: (event: GatewayEvent) => void): () => void {
    const kind = channel as GatewayEventKind;
    let handlers = this.eventHandlers.get(kind);
    if (!handlers) {
      handlers = new Set();
      this.eventHandlers.set(kind, handlers);
    }
    handlers.add(handler);
    return () => {
      handlers?.delete(handler);
    };
  }

  async connect(): Promise<void> {
    if (this.connected || this.connecting || this.closed) return;

    this.connecting = true;
    const token = await this.getToken();
    const wsUrl = `${this.url}${this.url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;

    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(wsUrl, this.protocols);
      } catch (e) {
        this.connecting = false;
        reject(e);
        return;
      }

      this.ws.onopen = () => {
        this.connected = true;
        this.connecting = false;
        this.reconnectAttempt = 0;
        this.notifyConnectionChange(true);
        resolve();
      };

      this.ws.onclose = (event) => {
        const wasConnected = this.connected;
        this.connected = false;
        this.connecting = false;
        this.ws = null;

        if (wasConnected) {
          this.notifyConnectionChange(false);
        }

        // Reject pending requests
        for (const [, pending] of this.pendingRequests) {
          clearTimeout(pending.timeout);
          pending.reject(new Error('WebSocket closed'));
        }
        this.pendingRequests.clear();

        // Auto-reconnect se não foi fechado intencionalmente
        if (!this.closed && !event.wasClean) {
          this.scheduleReconnect();
        }
      };

      this.ws.onerror = (error) => {
        if (this.connecting) {
          this.connecting = false;
          reject(error);
        }
      };

      this.ws.onmessage = (event) => {
        this.handleMessage(event.data);
      };
    });
  }

  disconnect(): void {
    this.closed = true;
    if (this.ws) {
      this.ws.close(1000, 'Client disconnect');
      this.ws = null;
    }
    this.connected = false;
  }

  onConnectionChange(listener: (connected: boolean) => void): () => void {
    this.connectionListeners.add(listener);
    return () => this.connectionListeners.delete(listener);
  }

  // ==========================================
  // Event Handling
  // ==========================================

  private handleMessage(data: string | ArrayBuffer | Blob): void {
    let text: string;
    if (typeof data === 'string') {
      text = data;
    } else if (data instanceof ArrayBuffer) {
      text = new TextDecoder().decode(data);
    } else if (data instanceof Blob) {
      // Blob precisa ser lido async - simplificação
      return;
    } else {
      return;
    }

    try {
      const message = JSON.parse(text);

      // Response to our request
      if (message.id && this.pendingRequests.has(message.id)) {
        const pending = this.pendingRequests.get(message.id)!;
        this.pendingRequests.delete(message.id);
        clearTimeout(pending.timeout);
        if (message.ok === false) {
          pending.reject(new Error(message.error?.message || 'Request failed'));
        } else {
          pending.resolve(message.result);
        }
        return;
      }

      // Notification/Event from server
      if (message.method === 'event' && message.params) {
        const event = message.params as GatewayEvent;
        this.dispatchEvent(event);
        return;
      }

      // Subscription confirmation
      if (message.method === 'subscribed') {
        return;
      }

    } catch (error) { logger.debug('Ignore parse errors', error); }
  }

  private dispatchEvent(event: GatewayEvent): void {
    // Wildcard handlers
    const wildcardHandlers = this.eventHandlers.get('*' as GatewayEventKind);
    wildcardHandlers?.forEach(h => { try { h(event); } catch (error) { logger.warn('[gateway-transport] event handler failed', error); } });

    // Specific handlers
    const handlers = this.eventHandlers.get(event.kind);
    handlers?.forEach(h => { try { h(event); } catch (error) { logger.warn('[gateway-transport] event handler failed', error); } });
  }

  on(kind: GatewayEventKind | '*', handler: (event: GatewayEvent) => void): () => void {
    const handlers = this.eventHandlers.get(kind) || new Set();
    handlers.add(handler);
    this.eventHandlers.set(kind, handlers);
    return () => handlers.delete(handler);
  }

  private notifyConnectionChange(connected: boolean): void {
    for (const listener of this.connectionListeners) {
      try { listener(connected); } catch (error) { logger.warn('[gateway-transport] connection listener failed', error); }
    }
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectAttempt >= this.reconnectOptions.maxAttempts) return;

    const delay = Math.min(
      this.reconnectOptions.baseDelayMs * Math.pow(2, this.reconnectAttempt),
      this.reconnectOptions.maxDelayMs
    );
    this.reconnectAttempt++;

    setTimeout(() => {
      if (!this.closed) {
        this.connect().catch(() => {});
      }
    }, delay);
  }
}