import type { P2pLocalIdentity, P2pPeerDescriptor } from './P2pPeer.js';

export interface IP2pPeerStore {
  getLocalIdentity(): Promise<P2pLocalIdentity | null>;
  saveLocalIdentity(identity: P2pLocalIdentity): Promise<void>;
  getPeer(peerId: string): Promise<P2pPeerDescriptor | null>;
  savePeer(peer: P2pPeerDescriptor): Promise<void>;
  listPeers(): Promise<P2pPeerDescriptor[]>;
  deletePeer(peerId: string): Promise<boolean>;
  updateLastSeen(peerId: string, timestamp?: string): Promise<void>;
}
