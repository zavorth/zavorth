import * as crypto from 'node:crypto';
import type { IP2pCryptoProvider } from '../../domain/IP2pCryptoProvider.js';
import type { IP2pPeerStore } from '../../domain/IP2pPeerStore.js';
import type { IP2pTransportAdapter } from '../../domain/IP2pTransportAdapter.js';
import type {
  P2pEncryptedEnvelope,
  P2pMemorySyncAckPayload,
  P2pMemorySyncDeltaPayload,
} from '../../domain/P2pEnvelope.js';
import type { P2pLocalIdentity } from '../../domain/P2pPeer.js';

export interface P2pMemoryRecord {
  key: string;
  value: unknown;
  category: string;
  updatedAt: string;
  version: number;
  contentHash: string;
}

export interface IP2pMemoryProviderPort {
  listRecords(sinceTimestamp?: string): Promise<P2pMemoryRecord[]>;
  applyRecord(record: P2pMemoryRecord): Promise<'applied' | 'skipped'>;
  getHeadHash(): Promise<string>;
}

export class InMemoryMemoryProviderPort implements IP2pMemoryProviderPort {
  private readonly records = new Map<string, P2pMemoryRecord>();

  public async listRecords(sinceTimestamp?: string): Promise<P2pMemoryRecord[]> {
    const list = Array.from(this.records.values());
    if (!sinceTimestamp) {
      return list;
    }
    const sinceTime = new Date(sinceTimestamp).getTime();
    return list.filter((r) => new Date(r.updatedAt).getTime() >= sinceTime);
  }

  public async applyRecord(record: P2pMemoryRecord): Promise<'applied' | 'skipped'> {
    const existing = this.records.get(record.key);
    if (existing) {
      if (
        record.version < existing.version ||
        (record.version === existing.version &&
          new Date(record.updatedAt).getTime() <= new Date(existing.updatedAt).getTime())
      ) {
        return 'skipped';
      }
    }
    this.records.set(record.key, record);
    return 'applied';
  }

  public async getHeadHash(): Promise<string> {
    const keys = Array.from(this.records.keys()).sort();
    const digest = crypto.createHash('sha256');
    for (const k of keys) {
      const rec = this.records.get(k)!;
      digest.update(`${k}:${rec.contentHash}:${rec.version}`);
    }
    return digest.digest('hex');
  }

  public set(key: string, value: unknown, category = 'facts'): void {
    const serialized = JSON.stringify(value);
    const contentHash = crypto.createHash('sha256').update(serialized).digest('hex');
    const existing = this.records.get(key);
    this.records.set(key, {
      key,
      value,
      category,
      updatedAt: new Date().toISOString(),
      version: existing ? existing.version + 1 : 1,
      contentHash,
    });
  }

  public get(key: string): P2pMemoryRecord | undefined {
    return this.records.get(key);
  }
}

export class P2pMemorySyncService {
  private readonly crypto: IP2pCryptoProvider;
  private readonly peerStore: IP2pPeerStore;
  private readonly memoryProvider: IP2pMemoryProviderPort;
  private readonly transport: IP2pTransportAdapter;

  constructor(deps: {
    crypto: IP2pCryptoProvider;
    peerStore: IP2pPeerStore;
    memoryProvider: IP2pMemoryProviderPort;
    transport: IP2pTransportAdapter;
  }) {
    this.crypto = deps.crypto;
    this.peerStore = deps.peerStore;
    this.memoryProvider = deps.memoryProvider;
    this.transport = deps.transport;
  }

  public async pushSync(
    targetPeerId: string,
    localIdentity: P2pLocalIdentity,
    sinceTimestamp?: string,
  ): Promise<{ syncId: string; recordCount: number; durationMs: number }> {
    const start = Date.now();
    const peer = await this.peerStore.getPeer(targetPeerId);
    if (!peer) {
      throw new Error(`Target peer "${targetPeerId}" is not in peer store.`);
    }
    if (peer.trustTier === 'blocked' || peer.trustTier === 'untrusted') {
      throw new Error(`Peer "${targetPeerId}" is not authorized for memory sync (trust: ${peer.trustTier}).`);
    }

    const records = await this.memoryProvider.listRecords(sinceTimestamp);
    const syncId = `sync_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    const deltaPayload: P2pMemorySyncDeltaPayload = {
      syncId,
      sinceTimestamp,
      records,
    };

    const sharedSecret = this.crypto.deriveSharedSecret(
      localIdentity.exchangePrivateKeyHex,
      peer.exchangePublicKeyHex,
    );

    const encrypted = this.crypto.encrypt(JSON.stringify(deltaPayload), sharedSecret);

    const envelopeWithoutSig = {
      version: '2026-11-07.p2p-v1' as const,
      messageId: `msg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      senderPeerId: localIdentity.peerId,
      recipientPeerId: targetPeerId,
      timestamp: new Date().toISOString(),
      nonce: crypto.randomBytes(8).toString('hex'),
      ivHex: encrypted.ivHex,
      authTagHex: encrypted.authTagHex,
      ciphertextHex: encrypted.ciphertextHex,
    };

    const sealed = this.crypto.sealEncryptedEnvelope(
      envelopeWithoutSig,
      localIdentity.signingPrivateKeyHex,
    );

    await this.transport.send(targetPeerId, sealed);
    await this.peerStore.updateLastSeen(targetPeerId);

    return {
      syncId,
      recordCount: records.length,
      durationMs: Date.now() - start,
    };
  }

  public async handleIncomingSync(
    envelope: P2pEncryptedEnvelope,
    localIdentity: P2pLocalIdentity,
  ): Promise<P2pEncryptedEnvelope> {
    const peer = await this.peerStore.getPeer(envelope.senderPeerId);
    if (!peer) {
      throw new Error(`Incoming envelope from unknown peer: ${envelope.senderPeerId}`);
    }

    const verified = this.crypto.verifyEncryptedEnvelope(envelope, peer.signingPublicKeyHex);
    if (!verified) {
      throw new Error('Encrypted envelope signature verification failed.');
    }

    const sharedSecret = this.crypto.deriveSharedSecret(
      localIdentity.exchangePrivateKeyHex,
      peer.exchangePublicKeyHex,
    );

    const decryptedJson = this.crypto.decrypt(
      {
        ciphertextHex: envelope.ciphertextHex,
        ivHex: envelope.ivHex,
        authTagHex: envelope.authTagHex,
      },
      sharedSecret,
    );

    const delta = JSON.parse(decryptedJson) as P2pMemorySyncDeltaPayload;
    let appliedCount = 0;
    let skippedCount = 0;

    for (const record of delta.records) {
      const res = await this.memoryProvider.applyRecord(record);
      if (res === 'applied') {
        appliedCount += 1;
      } else {
        skippedCount += 1;
      }
    }

    const currentHeadHash = await this.memoryProvider.getHeadHash();
    await this.peerStore.updateLastSeen(envelope.senderPeerId);

    const ackPayload: P2pMemorySyncAckPayload = {
      syncId: delta.syncId,
      appliedCount,
      skippedCount,
      currentHeadHash,
    };

    const encryptedAck = this.crypto.encrypt(JSON.stringify(ackPayload), sharedSecret);
    const ackEnvelopeWithoutSig = {
      version: '2026-11-07.p2p-v1' as const,
      messageId: `msg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      senderPeerId: localIdentity.peerId,
      recipientPeerId: envelope.senderPeerId,
      timestamp: new Date().toISOString(),
      nonce: crypto.randomBytes(8).toString('hex'),
      ivHex: encryptedAck.ivHex,
      authTagHex: encryptedAck.authTagHex,
      ciphertextHex: encryptedAck.ciphertextHex,
    };

    return this.crypto.sealEncryptedEnvelope(
      ackEnvelopeWithoutSig,
      localIdentity.signingPrivateKeyHex,
    );
  }
}
