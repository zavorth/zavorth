import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { VaultAuditReceiptService } from '../../security/vault/VaultAuditReceiptService.js';

export type ShareTargetKind = 'session' | 'transcript' | 'artifact';
export type ShareLinkStatus = 'active' | 'expired' | 'revoked';

export interface ShareLinkRecord {
  id: string;
  token: string;
  kind: ShareTargetKind;
  targetId: string;
  label?: string;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
  accessCount: number;
  lastAccessedAt: string | null;
  payload: Record<string, unknown>;
}

export interface CreateShareLinkOptions {
  kind: ShareTargetKind;
  targetId: string;
  payload: Record<string, unknown>;
  label?: string;
  expiresInHours?: number | null;
  createdBy?: string;
}

export interface ShareLinkAccessResult {
  valid: boolean;
  reason?: 'not_found' | 'expired' | 'revoked';
  share?: ShareLinkRecord;
}

export interface ShareLinkGatewayOptions {
  storageDir?: string;
  receiptService?: VaultAuditReceiptService;
  now?: () => Date;
}

export class ShareLinkGatewayService {
  private readonly storagePath: string;
  private readonly receiptService: VaultAuditReceiptService;
  private readonly now: () => Date;
  private readonly shares: Map<string, ShareLinkRecord> = new Map();

  constructor(options: ShareLinkGatewayOptions = {}) {
    const dir = options.storageDir || path.resolve(process.cwd(), '.zavorth', 'share-links');
    this.storagePath = path.join(dir, 'shares.json');
    this.receiptService = options.receiptService || new VaultAuditReceiptService();
    this.now = options.now || (() => new Date());
    this.load();
  }

  public createShareLink(options: CreateShareLinkOptions): ShareLinkRecord {
    const id = `share-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const token = `zshare_${crypto.randomBytes(24).toString('base64url')}`;
    const createdAt = this.now().toISOString();

    let expiresAt: string | null = null;
    if (typeof options.expiresInHours === 'number' && options.expiresInHours > 0) {
      const expDate = new Date(this.now().getTime() + options.expiresInHours * 3600 * 1000);
      expiresAt = expDate.toISOString();
    }

    const record: ShareLinkRecord = {
      id,
      token,
      kind: options.kind,
      targetId: options.targetId,
      label: options.label,
      createdAt,
      expiresAt,
      revokedAt: null,
      revokedBy: null,
      accessCount: 0,
      lastAccessedAt: null,
      payload: options.payload,
    };

    this.shares.set(token, record);
    this.save();

    this.receiptService.emit({
      action: 'store',
      itemId: id,
      domain: `share:${options.kind}`,
      status: 'success',
      actorId: options.createdBy || null,
      summary: `Created revocable share link for ${options.kind} '${options.targetId}'.`,
    });

    return record;
  }

  public getShareLink(token: string): ShareLinkAccessResult {
    const record = this.shares.get(token);
    if (!record) {
      return { valid: false, reason: 'not_found' };
    }

    if (record.revokedAt) {
      return { valid: false, reason: 'revoked', share: record };
    }

    if (record.expiresAt) {
      const expTime = new Date(record.expiresAt).getTime();
      if (this.now().getTime() > expTime) {
        return { valid: false, reason: 'expired', share: record };
      }
    }

    record.accessCount += 1;
    record.lastAccessedAt = this.now().toISOString();
    this.save();

    this.receiptService.emit({
      action: 'read',
      itemId: record.id,
      domain: `share:${record.kind}`,
      status: 'success',
      summary: `Read access granted for share link '${record.id}'.`,
    });

    return { valid: true, share: record };
  }

  public revoke(shareIdOrToken: string, revokedBy?: string): boolean {
    let target: ShareLinkRecord | null = null;
    for (const record of this.shares.values()) {
      if (record.id === shareIdOrToken || record.token === shareIdOrToken) {
        target = record;
        break;
      }
    }

    if (!target) {
      return false;
    }

    target.revokedAt = this.now().toISOString();
    target.revokedBy = revokedBy || 'operator';
    this.save();

    this.receiptService.emit({
      action: 'lock',
      itemId: target.id,
      domain: `share:${target.kind}`,
      status: 'success',
      actorId: revokedBy || null,
      summary: `Revoked share link '${target.id}' for target '${target.targetId}'.`,
    });

    return true;
  }

  public listShares(filter?: { status?: ShareLinkStatus; kind?: ShareTargetKind }): ShareLinkRecord[] {
    const list: ShareLinkRecord[] = [];
    const currentTime = this.now().getTime();

    for (const record of this.shares.values()) {
      if (filter?.kind && record.kind !== filter.kind) {
        continue;
      }

      let currentStatus: ShareLinkStatus = 'active';
      if (record.revokedAt) {
        currentStatus = 'revoked';
      } else if (record.expiresAt && currentTime > new Date(record.expiresAt).getTime()) {
        currentStatus = 'expired';
      }

      if (filter?.status && currentStatus !== filter.status) {
        continue;
      }

      list.push({ ...record });
    }

    return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public cleanExpired(): number {
    let removed = 0;
    const currentTime = this.now().getTime();

    for (const [token, record] of this.shares.entries()) {
      if (record.expiresAt && currentTime > new Date(record.expiresAt).getTime()) {
        this.shares.delete(token);
        removed += 1;
      }
    }

    if (removed > 0) {
      this.save();
    }
    return removed;
  }

  private load(): void {
    if (!fs.existsSync(this.storagePath)) {
      return;
    }

    try {
      const raw = fs.readFileSync(this.storagePath, 'utf8');
      const records = JSON.parse(raw) as ShareLinkRecord[];
      if (Array.isArray(records)) {
        for (const r of records) {
          if (r && r.token) {
            this.shares.set(r.token, r);
          }
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`[ShareLinkGatewayService] Failed to load share links: ${msg}`);
    }
  }

  private save(): void {
    try {
      const targetDir = path.dirname(this.storagePath);
      fs.mkdirSync(targetDir, { recursive: true });
      const records = Array.from(this.shares.values());
      fs.writeFileSync(this.storagePath, `${JSON.stringify(records, null, 2)}\n`, 'utf8');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`[ShareLinkGatewayService] Failed to persist share links: ${msg}`);
    }
  }
}
