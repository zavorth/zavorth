import type { P2pEncryptedEnvelope, P2pEnvelope } from './P2pEnvelope.js';

export type P2pTransportIncomingHandler = (
  envelope: P2pEncryptedEnvelope | P2pEnvelope,
  replySender?: (response: P2pEncryptedEnvelope | P2pEnvelope) => Promise<void>,
) => Promise<void>;

export interface P2pListenResult {
  readonly address: string;
  readonly port: number;
}

export interface IP2pTransportAdapter {
  readonly transportName: string;
  listen(options?: { host?: string; port?: number }): Promise<P2pListenResult>;
  connect(targetAddress: string, options?: { timeoutMs?: number }): Promise<void>;
  send(targetPeerId: string, envelope: P2pEncryptedEnvelope | P2pEnvelope): Promise<void>;
  onEnvelope(handler: P2pTransportIncomingHandler): () => void;
  disconnect(targetPeerId?: string): Promise<void>;
  close(): Promise<void>;
  isConnected(peerId: string): boolean;
  listConnectedPeerIds(): string[];
}
