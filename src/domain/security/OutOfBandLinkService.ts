import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const OOB_SECRET_TTL_MS = 15 * 60 * 1000;
export const OOB_VIEW_TTL_MS = 48 * 60 * 60 * 1000;
export const MAX_ACTIVE_VIEW_LINKS = 20;

export type OutOfBandLinkKind = 'secret-entry' | 'view-page';

export interface OutOfBandLinkRecord {
  readonly id: string;
  readonly token: string;
  readonly kind: OutOfBandLinkKind;
  readonly targetId: string;
  readonly label: string;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly consumedAt?: number;
  readonly openCount: number;
}

/**
 * OutOfBandLinkService — issues short-lived HMAC-signed web links for
 * external-chat users (WhatsApp/Telegram/Discord):
 *  - `secret-entry`: single-use 15m link so passwords/API keys never enter
 *    third-party chat history.
 *  - `view-page`: 48h read-only link for dashboards/tasks/approvals (capped at
 *    20 active links).
 */
export class OutOfBandLinkService {
  private readonly signingKey: Buffer;
  private readonly records = new Map<string, OutOfBandLinkRecord>();

  constructor(signingSecret?: string) {
    this.signingKey = signingSecret
      ? Buffer.from(signingSecret, 'utf8')
      : randomBytes(32);
  }

  private signId(id: string): string {
    const sig = createHmac('sha256', this.signingKey).update(id).digest('base64url');
    return `${id}.${sig}`;
  }

  private verifyToken(token: string): string | null {
    const dot = token.indexOf('.');
    if (dot <= 0) return null;
    const id = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expected = createHmac('sha256', this.signingKey).update(id).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return id;
  }

  public issueLink(input: {
    readonly kind: OutOfBandLinkKind;
    readonly targetId: string;
    readonly label: string;
    readonly ttlMs?: number;
    readonly now?: number;
  }): OutOfBandLinkRecord {
    const now = input.now ?? Date.now();
    this.pruneExpired(now);

    if (input.kind === 'view-page') {
      const activeViews = Array.from(this.records.values())
        .filter((r) => r.kind === 'view-page' && r.expiresAt > now)
        .sort((a, b) => a.createdAt - b.createdAt);
      while (activeViews.length >= MAX_ACTIVE_VIEW_LINKS) {
        const oldest = activeViews.shift();
        if (oldest) this.records.delete(oldest.id);
      }
    }

    const id = `oob_${randomBytes(12).toString('hex')}`;
    const defaultTtl = input.kind === 'secret-entry' ? OOB_SECRET_TTL_MS : OOB_VIEW_TTL_MS;
    const ttlMs = Math.max(60_000, Math.min(OOB_VIEW_TTL_MS, input.ttlMs ?? defaultTtl));
    const record: OutOfBandLinkRecord = {
      id,
      token: this.signId(id),
      kind: input.kind,
      targetId: input.targetId,
      label: input.label,
      createdAt: now,
      expiresAt: now + ttlMs,
      openCount: 0,
    };
    this.records.set(id, record);
    return record;
  }

  public openViewLink(token: string, now = Date.now()): OutOfBandLinkRecord | null {
    const id = this.verifyToken(token);
    if (!id) return null;
    const existing = this.records.get(id);
    if (!existing || existing.kind !== 'view-page' || existing.expiresAt <= now) return null;
    const updated: OutOfBandLinkRecord = {
      ...existing,
      openCount: existing.openCount + 1,
    };
    this.records.set(id, updated);
    return updated;
  }

  /**
   * Consumes a single-use secret-entry token atomically. Subsequent attempts
   * with the same token always return `null`.
   */
  public consumeSecretLink(token: string, now = Date.now()): OutOfBandLinkRecord | null {
    const id = this.verifyToken(token);
    if (!id) return null;
    const existing = this.records.get(id);
    if (!existing || existing.kind !== 'secret-entry' || existing.expiresAt <= now || existing.consumedAt) {
      return null;
    }
    const consumed: OutOfBandLinkRecord = {
      ...existing,
      consumedAt: now,
      openCount: existing.openCount + 1,
    };
    this.records.set(id, consumed);
    return consumed;
  }

  public listActiveViewLinks(now = Date.now()): readonly OutOfBandLinkRecord[] {
    this.pruneExpired(now);
    return Array.from(this.records.values()).filter((r) => r.kind === 'view-page' && r.expiresAt > now);
  }

  private pruneExpired(now: number): void {
    for (const [id, rec] of this.records.entries()) {
      if (rec.expiresAt <= now) {
        this.records.delete(id);
      }
    }
  }
}
