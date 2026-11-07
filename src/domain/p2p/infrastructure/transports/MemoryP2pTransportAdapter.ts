import type {
  IP2pTransportAdapter,
  P2pListenResult,
  P2pTransportIncomingHandler,
} from '../../domain/IP2pTransportAdapter.js';
import type {
  P2pEncryptedEnvelope,
  P2pEnvelope,
} from '../../domain/P2pEnvelope.js';

class MemoryBus {
  private static instance: MemoryBus | null = null;
  public static getInstance(): MemoryBus {
    if (!MemoryBus.instance) {
      MemoryBus.instance = new MemoryBus();
    }
    return MemoryBus.instance;
  }

  public static resetInstance(): void {
    MemoryBus.instance = null;
  }

  private readonly nodes: Map<string, MemoryP2pTransportAdapter> = new Map();

  public register(peerId: string, adapter: MemoryP2pTransportAdapter): void {
    this.nodes.set(peerId, adapter);
  }

  public unregister(peerId: string): void {
    this.nodes.delete(peerId);
  }

  public deliver(
    recipientPeerId: string,
    envelope: P2pEncryptedEnvelope | P2pEnvelope,
    replySender?: (response: P2pEncryptedEnvelope | P2pEnvelope) => Promise<void>,
  ): Promise<void> {
    const target = this.nodes.get(recipientPeerId);
    if (!target) {
      return Promise.reject(new Error(`Memory peer "${recipientPeerId}" is not registered on the in-memory bus.`));
    }
    return target.dispatchIncoming(envelope, replySender);
  }
}

export class MemoryP2pTransportAdapter implements IP2pTransportAdapter {
  public readonly transportName = 'memory';
  private readonly bus = MemoryBus.getInstance();
  private localPeerId: string | null = null;
  private readonly connectedPeers: Set<string> = new Set();
  private readonly handlers: Set<P2pTransportIncomingHandler> = new Set();
  private listening = false;

  constructor(localPeerId?: string) {
    if (localPeerId) {
      this.localPeerId = localPeerId;
      this.bus.register(localPeerId, this);
    }
  }

  public static resetBus(): void {
    MemoryBus.resetInstance();
  }

  public setLocalPeerId(peerId: string): void {
    if (this.localPeerId && this.localPeerId !== peerId) {
      this.bus.unregister(this.localPeerId);
    }
    this.localPeerId = peerId;
    this.bus.register(peerId, this);
  }

  public async listen(options?: { host?: string; port?: number }): Promise<P2pListenResult> {
    this.listening = true;
    const port = options?.port ?? 9999;
    const address = `mem://${this.localPeerId || 'peer'}:${port}`;
    return { address, port };
  }

  public async connect(targetAddress: string): Promise<void> {
    // format: mem://<targetPeerId>:<port>
    const match = targetAddress.match(/^mem:\/\/([^:/]+)/);
    if (match && match[1]) {
      this.connectedPeers.add(match[1]);
    }
  }

  public async send(
    targetPeerId: string,
    envelope: P2pEncryptedEnvelope | P2pEnvelope,
  ): Promise<void> {
    this.connectedPeers.add(targetPeerId);
    const replySender = async (response: P2pEncryptedEnvelope | P2pEnvelope): Promise<void> => {
      if (this.localPeerId) {
        await this.bus.deliver(this.localPeerId, response);
      }
    };
    await this.bus.deliver(targetPeerId, envelope, replySender);
  }

  public onEnvelope(handler: P2pTransportIncomingHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  public async disconnect(targetPeerId?: string): Promise<void> {
    if (targetPeerId) {
      this.connectedPeers.delete(targetPeerId);
    } else {
      this.connectedPeers.clear();
    }
  }

  public async close(): Promise<void> {
    if (this.localPeerId) {
      this.bus.unregister(this.localPeerId);
    }
    this.connectedPeers.clear();
    this.handlers.clear();
    this.listening = false;
  }

  public isConnected(peerId: string): boolean {
    return this.connectedPeers.has(peerId);
  }

  public listConnectedPeerIds(): string[] {
    return Array.from(this.connectedPeers);
  }

  public async dispatchIncoming(
    envelope: P2pEncryptedEnvelope | P2pEnvelope,
    replySender?: (response: P2pEncryptedEnvelope | P2pEnvelope) => Promise<void>,
  ): Promise<void> {
    this.connectedPeers.add(envelope.senderPeerId);
    const promises = Array.from(this.handlers).map((handler) =>
      handler(envelope, replySender),
    );
    await Promise.all(promises);
  }
}
