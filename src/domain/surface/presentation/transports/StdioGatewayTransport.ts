/**
 * StdioGatewayTransport — Transport stdio para CLI, scripts, CI/CD.
 *
 * JSON-RPC sobre stdin/stdout. Linha por linha (newline-delimited).
 * Ideal para: CLI, subprocessos, pipelines, testes, automação.
 */
import type { GatewayTransportAdapter, TransportCapabilities, GatewayEvent, GatewayEventKind } from '@zavorth/domain/gateway/contracts/GatewayControlProtocol.js';
import { logger } from '../../../../logger.js';

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
};

export class StdioGatewayTransport implements GatewayTransportAdapter {
  readonly transportType = 'stdio';
  readonly capabilities: TransportCapabilities = {
    streaming: true,
    bidirectional: true,
    persistent: false,
    auth: 'none',
  };

  private readonly pendingRequests = new Map<string, PendingRequest>();
  private readonly eventHandlers = new Map<GatewayEventKind | '*', Set<(event: GatewayEvent) => void>>();
  private readonly connectionListeners = new Set<(connected: boolean) => void>();
  private connected = false;
  private requestId = 0;
  private buffer = '';
  private closed = false;

  constructor() {
    this.setupStdio();
  }

  private setupStdio(): void {
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk: string) => {
      this.buffer += chunk;
      this.processBuffer();
    });

    process.stdin.on('end', () => {
      this.handleDisconnect();
    });

    process.stdin.on('error', (err) => {
      this.handleError(err);
    });

    // Evita que o processo saia enquanto stdin está aberto
    process.stdin.resume();
    this.connected = true;
    this.notifyConnectionChange(true);
  }

  private processBuffer(): void {
    let newlineIndex;
    while ((newlineIndex = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, newlineIndex).trim();
      this.buffer = this.buffer.slice(newlineIndex + 1);
      if (line) {
        this.handleMessage(line);
      }
    }
  }

  private handleMessage(line: string): void {
    try {
      const message = JSON.parse(line);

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

    } catch (error) { logger.debug('Ignore parse errors: invalid line.', error); }
  }

  private dispatchEvent(event: GatewayEvent): void {
    const wildcardHandlers = this.eventHandlers.get('*' as GatewayEventKind);
    wildcardHandlers?.forEach(h => { try { h(event); } catch (error) { logger.warn('[gateway-transport] event handler failed', error); } });

    const handlers = this.eventHandlers.get(event.kind);
    handlers?.forEach(h => { try { h(event); } catch (error) { logger.warn('[gateway-transport] event handler failed', error); } });
  }

  // ==========================================
  // GatewayTransportAdapter Implementation
  // ==========================================

  async call<T>(method: string, params?: Record<string, unknown>): Promise<T> {
    if (!this.connected) {
      throw new Error('Stdio transport not connected');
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
      this.write(message);
    });
  }

  notify(method: string, params?: Record<string, unknown>): void {
    if (!this.connected) return;
    const message = JSON.stringify({ method, params: params ?? {} });
    this.write(message);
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
    if (this.connected) return;
    // Stdio já está "conectado" no constructor
    this.connected = true;
    this.notifyConnectionChange(true);
  }

  disconnect(): void {
    if (this.closed) return;
    this.closed = true;
    this.connected = false;
    this.notifyConnectionChange(false);

    // Reject pending
    for (const [, pending] of this.pendingRequests) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('Transport disconnected'));
    }
    this.pendingRequests.clear();
  }

  onConnectionChange(listener: (connected: boolean) => void): () => void {
    this.connectionListeners.add(listener);
    return () => this.connectionListeners.delete(listener);
  }

  // ==========================================
  // Helpers
  // ==========================================

  private write(message: string): void {
    try {
      process.stdout.write(message + '\n');
    } catch (error) { logger.debug('stdout closed', error); }
  }

  private handleDisconnect(): void {
    if (this.closed) return;
    this.closed = true;
    this.connected = false;
    this.notifyConnectionChange(false);

    for (const [, pending] of this.pendingRequests) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('Stdio closed'));
    }
    this.pendingRequests.clear();
  }

  private handleError(err: Error): void {
    for (const [, pending] of this.pendingRequests) {
      clearTimeout(pending.timeout);
      pending.reject(err);
    }
    this.pendingRequests.clear();
  }

  private notifyConnectionChange(connected: boolean): void {
    for (const listener of this.connectionListeners) {
      try { listener(connected); } catch (error) { logger.warn('[gateway-transport] connection listener failed', error); }
    }
  }

  on(kind: GatewayEventKind | '*', handler: (event: GatewayEvent) => void): () => void {
    const handlers = this.eventHandlers.get(kind) || new Set();
    handlers.add(handler);
    this.eventHandlers.set(kind, handlers);
    return () => handlers.delete(handler);
  }
}