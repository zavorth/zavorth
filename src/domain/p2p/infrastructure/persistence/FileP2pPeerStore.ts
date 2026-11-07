import * as fs from 'node:fs';
import * as path from 'node:path';
import type { IP2pPeerStore } from '../../domain/IP2pPeerStore.js';
import type { P2pLocalIdentity, P2pPeerDescriptor } from '../../domain/P2pPeer.js';

export class FileP2pPeerStore implements IP2pPeerStore {
  private readonly storageDir: string;
  private readonly identityFile: string;
  private readonly peersFile: string;
  private cachedIdentity: P2pLocalIdentity | null = null;
  private cachedPeers: Map<string, P2pPeerDescriptor> = new Map();
  private loaded = false;

  constructor(storageDir: string) {
    this.storageDir = storageDir;
    this.identityFile = path.join(storageDir, 'local-identity.json');
    this.peersFile = path.join(storageDir, 'peers.json');
  }

  public async getLocalIdentity(): Promise<P2pLocalIdentity | null> {
    await this.ensureLoaded();
    return this.cachedIdentity;
  }

  public async saveLocalIdentity(identity: P2pLocalIdentity): Promise<void> {
    await this.ensureLoaded();
    this.cachedIdentity = identity;
    await this.atomicWriteJson(this.identityFile, identity);
  }

  public async getPeer(peerId: string): Promise<P2pPeerDescriptor | null> {
    await this.ensureLoaded();
    return this.cachedPeers.get(peerId) ?? null;
  }

  public async savePeer(peer: P2pPeerDescriptor): Promise<void> {
    await this.ensureLoaded();
    this.cachedPeers.set(peer.peerId, peer);
    await this.persistPeers();
  }

  public async listPeers(): Promise<P2pPeerDescriptor[]> {
    await this.ensureLoaded();
    return Array.from(this.cachedPeers.values());
  }

  public async deletePeer(peerId: string): Promise<boolean> {
    await this.ensureLoaded();
    const existed = this.cachedPeers.delete(peerId);
    if (existed) {
      await this.persistPeers();
    }
    return existed;
  }

  public async updateLastSeen(peerId: string, timestamp?: string): Promise<void> {
    await this.ensureLoaded();
    const existing = this.cachedPeers.get(peerId);
    if (!existing) {
      return;
    }
    const updated: P2pPeerDescriptor = {
      ...existing,
      lastSeenAt: timestamp || new Date().toISOString(),
    };
    this.cachedPeers.set(peerId, updated);
    await this.persistPeers();
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) {
      return;
    }
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }

    if (fs.existsSync(this.identityFile)) {
      try {
        const raw = fs.readFileSync(this.identityFile, 'utf8');
        this.cachedIdentity = JSON.parse(raw) as P2pLocalIdentity;
      } catch {
        this.cachedIdentity = null;
      }
    }

    if (fs.existsSync(this.peersFile)) {
      try {
        const raw = fs.readFileSync(this.peersFile, 'utf8');
        const list = JSON.parse(raw) as P2pPeerDescriptor[];
        this.cachedPeers = new Map(list.map((item) => [item.peerId, item]));
      } catch {
        this.cachedPeers = new Map();
      }
    }

    this.loaded = true;
  }

  private async persistPeers(): Promise<void> {
    const list = Array.from(this.cachedPeers.values());
    await this.atomicWriteJson(this.peersFile, list);
  }

  private async atomicWriteJson(filePath: string, data: unknown): Promise<void> {
    const tempPath = `${filePath}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
    const serialized = JSON.stringify(data, null, 2);
    fs.writeFileSync(tempPath, serialized, 'utf8');
    fs.renameSync(tempPath, filePath);
  }
}
