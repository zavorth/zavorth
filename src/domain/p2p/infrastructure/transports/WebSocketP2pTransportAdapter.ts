import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import { logger } from '../../../../logger.js';
import type {
  IP2pTransportAdapter,
  P2pListenResult,
  P2pTransportIncomingHandler,
} from '../../domain/IP2pTransportAdapter.js';
import type {
  P2pEncryptedEnvelope,
  P2pEnvelope,
} from '../../domain/P2pEnvelope.js';

interface OutboundConnection {
  socket: WebSocket;
  targetAddress: string;
  peerId?: string;
}

export class WebSocketP2pTransportAdapter implements IP2pTransportAdapter {
  public readonly transportName = 'websocket';
  private server: WebSocketServer | null = null;
  private localPeerId: string | null = null;
  private readonly handlers: Set<P2pTransportIncomingHandler> = new Set();
  private readonly outbound: Map<string, OutboundConnection> = new Map();
  private readonly inbound: Map<string, WebSocket> = new Map();
  private listenPort = 0;
  private listenHost = '0.0.0.0';

  constructor(localPeerId?: string) {
    if (localPeerId) {
      this.localPeerId = localPeerId;
    }
  }

  public setLocalPeerId(peerId: string): void {
    this.localPeerId = peerId;
  }

  public async listen(options?: { host?: string; port?: number }): Promise<P2pListenResult> {
    const host = options?.host ?? '0.0.0.0';
    const port = options?.port ?? 4200;

    return new Promise<P2pListenResult>((resolve, reject) => {
      try {
        const wss = new WebSocketServer({ host, port }, () => {
          this.server = wss;
          this.listenHost = host;
          const addr = wss.address();
          this.listenPort = typeof addr === 'object' && addr ? addr.port : port;
          const displayAddress = `ws://${host === '0.0.0.0' ? '127.0.0.1' : host}:${this.listenPort}`;
          logger.info(`[WebSocketP2pTransport] Listening on ${displayAddress}`);
          resolve({
            address: displayAddress,
            port: this.listenPort,
          });
        });

        wss.on('connection', (socket: WebSocket) => {
          this.handleInboundSocket(socket);
        });

        wss.on('error', (err: Error) => {
          logger.warn(`[WebSocketP2pTransport] Server error: ${err.message}`);
          reject(err);
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  public async connect(targetAddress: string, options?: { timeoutMs?: number }): Promise<void> {
    const timeoutMs = options?.timeoutMs ?? 5000;

    return new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(targetAddress);
      let settled = false;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          socket.close();
          reject(new Error(`Connection to "${targetAddress}" timed out after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      socket.on('open', () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.outbound.set(targetAddress, { socket, targetAddress });
          logger.info(`[WebSocketP2pTransport] Connected to ${targetAddress}`);
          resolve();
        }
      });

      socket.on('message', (data: Buffer | string) => {
        this.processIncomingMessage(data, socket);
      });

      socket.on('error', (err: Error) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        } else {
          logger.warn(`[WebSocketP2pTransport] Socket error on ${targetAddress}: ${err.message}`);
        }
      });

      socket.on('close', () => {
        this.outbound.delete(targetAddress);
      });
    });
  }

  public async send(
    targetPeerId: string,
    envelope: P2pEncryptedEnvelope | P2pEnvelope,
  ): Promise<void> {
    const payloadStr = JSON.stringify(envelope);

    // Check inbound sockets first
    const inboundSocket = this.inbound.get(targetPeerId);
    if (inboundSocket && inboundSocket.readyState === WebSocket.OPEN) {
      inboundSocket.send(payloadStr);
      return;
    }

    // Check outbound sockets
    for (const [_, connection] of Array.from(this.outbound.entries())) {
      if (
        (connection.peerId && connection.peerId === targetPeerId) ||
        connection.socket.readyState === WebSocket.OPEN
      ) {
        connection.peerId = targetPeerId;
        connection.socket.send(payloadStr);
        return;
      }
    }

    throw new Error(`Target peer "${targetPeerId}" is not connected to this transport.`);
  }

  public onEnvelope(handler: P2pTransportIncomingHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  public async disconnect(targetPeerId?: string): Promise<void> {
    if (targetPeerId) {
      const inboundSocket = this.inbound.get(targetPeerId);
      if (inboundSocket) {
        inboundSocket.close();
        this.inbound.delete(targetPeerId);
      }
      for (const [address, connection] of Array.from(this.outbound.entries())) {
        if (connection.peerId === targetPeerId) {
          connection.socket.close();
          this.outbound.delete(address);
        }
      }
    } else {
      for (const socket of Array.from(this.inbound.values())) {
        socket.close();
      }
      this.inbound.clear();
      for (const connection of Array.from(this.outbound.values())) {
        connection.socket.close();
      }
      this.outbound.clear();
    }
  }

  public async close(): Promise<void> {
    await this.disconnect();
    this.handlers.clear();
    if (this.server) {
      await new Promise<void>((resolve) => {
        this.server?.close(() => resolve());
      });
      this.server = null;
    }
  }

  public isConnected(peerId: string): boolean {
    const inboundSocket = this.inbound.get(peerId);
    if (inboundSocket && inboundSocket.readyState === WebSocket.OPEN) {
      return true;
    }
    for (const connection of Array.from(this.outbound.values())) {
      if (connection.peerId === peerId && connection.socket.readyState === WebSocket.OPEN) {
        return true;
      }
    }
    return false;
  }

  public listConnectedPeerIds(): string[] {
    const set = new Set<string>();
    for (const [id, socket] of Array.from(this.inbound.entries())) {
      if (socket.readyState === WebSocket.OPEN) {
        set.add(id);
      }
    }
    for (const connection of Array.from(this.outbound.values())) {
      if (connection.peerId && connection.socket.readyState === WebSocket.OPEN) {
        set.add(connection.peerId);
      }
    }
    return Array.from(set);
  }

  private handleInboundSocket(socket: WebSocket): void {
    socket.on('message', (data: Buffer | string) => {
      this.processIncomingMessage(data, socket);
    });

    socket.on('close', () => {
      for (const [id, s] of Array.from(this.inbound.entries())) {
        if (s === socket) {
          this.inbound.delete(id);
          break;
        }
      }
    });

    socket.on('error', (err: Error) => {
      logger.warn(`[WebSocketP2pTransport] Inbound socket error: ${err.message}`);
    });
  }

  private processIncomingMessage(data: Buffer | string, socket: WebSocket): void {
    try {
      const text = typeof data === 'string' ? data : data.toString('utf8');
      const envelope = JSON.parse(text) as P2pEncryptedEnvelope | P2pEnvelope;

      if (!envelope || !envelope.senderPeerId || !envelope.version) {
        return;
      }

      this.inbound.set(envelope.senderPeerId, socket);

      const replySender = async (response: P2pEncryptedEnvelope | P2pEnvelope): Promise<void> => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify(response));
        }
      };

      for (const handler of Array.from(this.handlers)) {
        handler(envelope, replySender).catch((err: unknown) => {
          logger.warn(`[WebSocketP2pTransport] Handler error: ${err instanceof Error ? err.message : String(err)}`);
        });
      }
    } catch (err) {
      logger.warn(`[WebSocketP2pTransport] Failed to parse message: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
