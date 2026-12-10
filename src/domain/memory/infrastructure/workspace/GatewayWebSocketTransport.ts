/**
 * Gateway RPC transport over the gateway's own WebSocket.
 *
 * The gateway speaks JSON-RPC 2.0 over a WebSocket, one frame per message,
 * and answers a request with the frame that carries its id. This transport
 * speaks exactly that, and nothing more: the memory plane asks two questions
 * about projects, and the transport must not become a second protocol.
 *
 * The client lives here, in the core, because the core is what runs in
 * production: the shared client of the desktop application ships as
 * TypeScript source and is not loadable from a runtime bundle.
 *
 * The connection is opened on the first request and kept for the life of the
 * transport. A request that cannot be delivered is an error the caller
 * degrades from: the memory plane must never fail a conversation because the
 * project authority is down.
 */

import { WebSocket, type RawData } from 'ws';

import type { GatewayRpcTransport } from './GatewayRpcTransport.js';
import { logger } from '../../../../logger.js';

const DEFAULT_REQUEST_TIMEOUT_MS = 5_000;
const DEFAULT_CONNECT_TIMEOUT_MS = 5_000;

/** The frame the gateway answers a request with. */
type GatewayFrame = {
  id?: string | number | null;
  result?: unknown;
  error?: { code?: number; message?: string } | null;
};

export type GatewayWebSocketTransportOptions = {
  /** The WebSocket endpoint of a running gateway. */
  readonly endpoint: string;
  /** Credential presented to the gateway, when it asks for one. */
  readonly token?: string | null;
  readonly requestTimeoutMs?: number;
  readonly connectTimeoutMs?: number;
};

/**
 * The gateway takes its credential in the query of the endpoint, the same way
 * the desktop presents it.
 */
const endpointWithCredential = (endpoint: string, token: string | null | undefined): string => {
  const credential = String(token ?? '').trim();
  if (!credential) {
    return endpoint;
  }
  const separator = endpoint.includes('?') ? '&' : '?';
  return `${endpoint}${separator}token=${encodeURIComponent(credential)}`;
};

export class GatewayWebSocketTransport implements GatewayRpcTransport {
  private readonly endpoint: string;
  private readonly requestTimeoutMs: number;
  private readonly connectTimeoutMs: number;
  private socket: WebSocket | null = null;
  private connecting: Promise<WebSocket> | null = null;
  private nextRequestId = 0;
  private readonly pending = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }
  >();

  constructor(options: GatewayWebSocketTransportOptions) {
    this.endpoint = endpointWithCredential(options.endpoint, options.token);
    this.requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    this.connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
  }

  public async request(method: string, params: Record<string, unknown>): Promise<unknown> {
    const socket = await this.connect();
    const id = `memory-scope-${++this.nextRequestId}`;
    const frame = JSON.stringify({ jsonrpc: '2.0', id, method, params });

    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`The project gateway did not answer ${method} in time.`));
      }, this.requestTimeoutMs);
      timer.unref?.();

      this.pending.set(id, { resolve, reject, timer });

      try {
        socket.send(frame);
      } catch (error: unknown) {
        this.settle(id, { error: error instanceof Error ? error : new Error(String(error)) });
      }
    });
  }

  /** Releases the connection. The transport stays usable afterwards. */
  public close(): void {
    this.socket?.close();
    this.socket = null;
    this.connecting = null;
    this.failPending(new Error('The project gateway connection was closed.'));
  }

  private connect(): Promise<WebSocket> {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      return Promise.resolve(this.socket);
    }
    if (!this.connecting) {
      this.connecting = this.open().catch((error: unknown) => {
        // A failed attempt must not poison the transport: the next request
        // tries again, because the gateway may come back.
        this.connecting = null;
        throw error;
      });
    }
    return this.connecting;
  }

  private open(): Promise<WebSocket> {
    return new Promise<WebSocket>((resolve, reject) => {
      const socket = new WebSocket(this.endpoint);
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        socket.terminate();
        reject(new Error('The project gateway could not be reached.'));
      }, this.connectTimeoutMs);
      timer.unref?.();

      socket.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.socket = socket;
        resolve(socket);
      });

      socket.on('message', (data: RawData) => this.receive(data));

      socket.on('error', (error: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      });

      socket.on('close', () => {
        clearTimeout(timer);
        if (this.socket === socket) {
          this.socket = null;
          this.connecting = null;
        }
        this.failPending(new Error('The project gateway closed the connection.'));
      });
    });
  }

  private receive(data: RawData): void {
    const parsed = this.parse(data);
    if (!parsed) {
      return;
    }
    const id = parsed.id;
    if (typeof id !== 'string' && typeof id !== 'number') {
      // A frame without an id is a notification; the memory plane asked no
      // question, so there is nothing to answer.
      return;
    }
    const key = String(id);
    if (!this.pending.has(key)) {
      return;
    }
    if (parsed.error) {
      const message = parsed.error.message || 'The project gateway refused the request.';
      this.settle(key, { error: new Error(message) });
      return;
    }
    this.settle(key, { result: parsed.result });
  }

  private parse(data: RawData): GatewayFrame | null {
    try {
      const text = typeof data === 'string' ? data : data.toString('utf8');
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') {
        return null;
      }
      return parsed as GatewayFrame;
    } catch {
      // A frame the gateway sends that is not JSON is not an answer to a
      // question of the memory plane.
      return null;
    }
  }

  private settle(id: string, outcome: { result?: unknown; error?: Error }): void {
    const entry = this.pending.get(id);
    if (!entry) {
      return;
    }
    this.pending.delete(id);
    clearTimeout(entry.timer);
    if (outcome.error) {
      entry.reject(outcome.error);
      return;
    }
    entry.resolve(outcome.result);
  }

  private failPending(error: Error): void {
    for (const [id, entry] of this.pending) {
      this.pending.delete(id);
      clearTimeout(entry.timer);
      entry.reject(error);
    }
  }
}
