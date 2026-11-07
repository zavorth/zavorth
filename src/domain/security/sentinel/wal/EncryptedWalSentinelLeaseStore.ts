import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ISentinelLeaseStore, SentinelLeaseRecord } from './ISentinelLeaseStore.js';
import { logger } from '../../../../logger.js';

interface WalEntry {
  type: 'issue' | 'consume' | 'revoke';
  leaseId: string;
  secretKey?: string;
  expiresAt?: number;
  signature?: string;
  timestamp: number;
}

export interface EncryptedWalSentinelLeaseStoreOptions {
  walFilePath: string;
  encryptionKey: string;
  now?: () => number;
}

/**
 * High-assurance, crash-resilient write-ahead log for Sentinel authorization leases.
 * Protects transient surrogate access tokens across daemon crashes and sudden restarts
 * using AES-256-GCM encrypted disk journaling.
 */
export class EncryptedWalSentinelLeaseStore implements ISentinelLeaseStore {
  private readonly walFilePath: string;
  private readonly derivedKey: Buffer;
  private readonly now: () => number;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(options: EncryptedWalSentinelLeaseStoreOptions) {
    this.walFilePath = options.walFilePath;
    this.now = options.now ?? (() => Date.now());
    this.derivedKey = crypto.createHash('sha256').update(options.encryptionKey).digest();
    fs.mkdirSync(path.dirname(this.walFilePath), { recursive: true });
  }

  public async recordLease(lease: SentinelLeaseRecord): Promise<void> {
    const entry: WalEntry = {
      type: 'issue',
      leaseId: lease.leaseId,
      secretKey: lease.secretKey,
      expiresAt: lease.expiresAt,
      signature: lease.signature,
      timestamp: lease.createdAt,
    };
    await this.appendEntry(entry);
  }

  public async consumeLease(leaseId: string): Promise<void> {
    const entry: WalEntry = {
      type: 'consume',
      leaseId,
      timestamp: this.now(),
    };
    await this.appendEntry(entry);
  }

  public async revokeLease(leaseId: string): Promise<void> {
    const entry: WalEntry = {
      type: 'revoke',
      leaseId,
      timestamp: this.now(),
    };
    await this.appendEntry(entry);
  }

  public async rehydrate(
    currentTime: number = this.now(),
  ): Promise<Map<string, { secretKey: string; expiresAt: number; signature: string }>> {
    const active = new Map<string, { secretKey: string; expiresAt: number; signature: string }>();
    if (!fs.existsSync(this.walFilePath)) {
      return active;
    }

    const entries = await this.readAllEntries();
    for (const entry of entries) {
      if (entry.type === 'issue' && entry.secretKey && entry.expiresAt && entry.signature) {
        if (entry.expiresAt > currentTime) {
          active.set(entry.leaseId, {
            secretKey: entry.secretKey,
            expiresAt: entry.expiresAt,
            signature: entry.signature,
          });
        }
      } else if (entry.type === 'consume' || entry.type === 'revoke') {
        active.delete(entry.leaseId);
      }
    }

    if (entries.length > 50) {
      await this.compactWithEntries(active);
    }

    logger.info(`[EncryptedWalLeaseStore] Rehydrated ${active.size} active leases from ${this.walFilePath}`);
    return active;
  }

  public async compact(): Promise<void> {
    const active = await this.rehydrate();
    await this.compactWithEntries(active);
  }

  public async close(): Promise<void> {
    await this.writeQueue;
  }

  private async appendEntry(entry: WalEntry): Promise<void> {
    this.writeQueue = this.writeQueue.then(async () => {
      const plaintext = JSON.stringify(entry);
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', this.derivedKey, iv);
      const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      const line = `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}\n`;
      await fs.promises.appendFile(this.walFilePath, line, 'utf8');
    });
    return this.writeQueue;
  }

  private async readAllEntries(): Promise<WalEntry[]> {
    const content = await fs.promises.readFile(this.walFilePath, 'utf8');
    const lines = content.split('\n').filter((l) => l.trim().length > 0);
    const entries: WalEntry[] = [];

    for (const line of lines) {
      const parts = line.split(':');
      if (parts.length !== 3) {
        logger.warn('[EncryptedWalLeaseStore] Corrupt or unparseable WAL entry, skipping line');
        continue;
      }
      try {
        const [ivHex, tagHex, dataHex] = parts as [string, string, string];
        const iv = Buffer.from(ivHex, 'hex');
        const tag = Buffer.from(tagHex, 'hex');
        const data = Buffer.from(dataHex, 'hex');
        const decipher = crypto.createDecipheriv('aes-256-gcm', this.derivedKey, iv);
        decipher.setAuthTag(tag);
        const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
        const parsed = JSON.parse(decrypted) as WalEntry;
        entries.push(parsed);
      } catch (err: unknown) {
        logger.warn('[EncryptedWalLeaseStore] Decryption failed for WAL line, skipping', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return entries;
  }

  private async compactWithEntries(
    active: Map<string, { secretKey: string; expiresAt: number; signature: string }>,
  ): Promise<void> {
    this.writeQueue = this.writeQueue.then(async () => {
      const tempPath = `${this.walFilePath}.compact.${Date.now()}`;
      const lines: string[] = [];
      const timestamp = this.now();

      for (const [leaseId, val] of active.entries()) {
        const entry: WalEntry = {
          type: 'issue',
          leaseId,
          secretKey: val.secretKey,
          expiresAt: val.expiresAt,
          signature: val.signature,
          timestamp,
        };
        const plaintext = JSON.stringify(entry);
        const iv = crypto.randomBytes(12);
        const cipher = crypto.createCipheriv('aes-256-gcm', this.derivedKey, iv);
        const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
        const tag = cipher.getAuthTag();
        lines.push(`${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`);
      }

      await fs.promises.writeFile(tempPath, lines.length > 0 ? `${lines.join('\n')}\n` : '', 'utf8');
      await fs.promises.rename(tempPath, this.walFilePath);
      logger.info(`[EncryptedWalLeaseStore] Compacted WAL to ${active.size} active records`);
    });
    return this.writeQueue;
  }
}
