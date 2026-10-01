import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { logger } from '../../../logger.js';

export type VaultAuditAction =
  | 'unlock'
  | 'lock'
  | 'store'
  | 'read'
  | 'list'
  | 'totp'
  | 'sign_in'
  | 'card_access'
  | 'import';

export type VaultAuditStatus = 'success' | 'denied' | 'approval_required' | 'failed';

export interface VaultAuditReceipt {
  id: string;
  createdAt: string;
  action: VaultAuditAction;
  itemId: string | null;
  domain: string | null;
  secretRefId: string | null;
  status: VaultAuditStatus;
  doubleConfirmationConfirmed: boolean | null;
  actorId: string | null;
  summary: string;
}

export interface VaultAuditReceiptInput {
  action: VaultAuditAction;
  itemId?: string | null;
  domain?: string | null;
  secretRefId?: string | null;
  status: VaultAuditStatus;
  doubleConfirmationConfirmed?: boolean | null;
  actorId?: string | null;
  summary: string;
}

export interface VaultAuditReceiptServiceOptions {
  storageDir?: string;
  now?: () => Date;
}

export class VaultAuditReceiptService {
  private readonly storageDir: string;
  private readonly now: () => Date;

  constructor(options: VaultAuditReceiptServiceOptions = {}) {
    this.storageDir = options.storageDir || path.resolve(process.cwd(), '.zavorth', 'receipts');
    this.now = options.now || (() => new Date());
  }

  public emit(input: VaultAuditReceiptInput): VaultAuditReceipt {
    const receipt: VaultAuditReceipt = {
      id: `vault-receipt-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: this.now().toISOString(),
      action: input.action,
      itemId: input.itemId || null,
      domain: input.domain || null,
      secretRefId: input.secretRefId || null,
      status: input.status,
      doubleConfirmationConfirmed: input.doubleConfirmationConfirmed ?? null,
      actorId: input.actorId || null,
      summary: input.summary,
    };

    try {
      this.persistReceipt(receipt);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`[VaultAuditReceiptService] Failed to persist receipt: ${message}`);
    }

    return receipt;
  }

  public getReceiptsPath(): string {
    return path.join(this.storageDir, 'vault-receipts.json');
  }

  private persistReceipt(receipt: VaultAuditReceipt): void {
    fs.mkdirSync(this.storageDir, { recursive: true });
    const targetFile = this.getReceiptsPath();

    let existing: VaultAuditReceipt[] = [];
    if (fs.existsSync(targetFile)) {
      try {
        const raw = fs.readFileSync(targetFile, 'utf8');
        existing = JSON.parse(raw) as VaultAuditReceipt[];
        if (!Array.isArray(existing)) {
          existing = [];
        }
      } catch {
        existing = [];
      }
    }

    existing.push(receipt);
    fs.writeFileSync(targetFile, `${JSON.stringify(existing, null, 2)}\n`, 'utf8');
  }
}
