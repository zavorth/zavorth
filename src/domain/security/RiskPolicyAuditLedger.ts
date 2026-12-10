import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { redactSecretValue } from './SecretRedactionService.js';
import { logger } from '../../logger.js';

/**
 * Append-only audit ledger for risk policy changes.
 *
 * Every posture or concession change appends one entry whose hash chains to the
 * previous entry, so any after-the-fact edit or removal breaks verification.
 * The ledger never stores raw secrets and never rewrites history.
 */

export const RISK_POLICY_AUDIT_LEDGER_VERSION = 'risk-policy-audit/v1' as const;

export type RiskPolicyAuditEventKind =
  | 'posture.set'
  | 'posture.reset'
  | 'posture.resetAll'
  | 'concession.grant'
  | 'concession.revoke'
  | 'concession.expired'
  | 'voice.confirmation.prepared'
  | 'voice.confirmation.accepted'
  | 'voice.confirmation.rejected'
  | 'voice.confirmation.consumed';

export type RiskPolicyAuditEntry = {
  sequence: number;
  eventType: RiskPolicyAuditEventKind;
  category: string | 'all';
  posture?: string;
  previousPosture?: string;
  expiresAt?: string | null;
  actorId: string | null;
  sourceSurface: string | null;
  origin: 'operator' | 'agent' | 'system';
  timestamp: string;
  reason: string | null;
  entryHash: string;
  previousHash: string;
};

export type RiskPolicyAuditVerification = {
  valid: boolean;
  entryCount: number;
  firstSequence: number | null;
  lastSequence: number | null;
  brokenAtSequence: number | null;
  reason: string;
};

export type RiskPolicyAuditLedgerOptions = {
  projectRoot?: string;
  ledgerPath?: string;
  now?: () => Date;
  fs?: Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync' | 'renameSync'>;
};

const GENESIS_HASH = 'genesis';

function computeEntryHash(entry: Omit<RiskPolicyAuditEntry, 'entryHash'>): string {
  const canonical = JSON.stringify({
    sequence: entry.sequence,
    eventType: entry.eventType,
    category: entry.category,
    posture: entry.posture ?? null,
    previousPosture: entry.previousPosture ?? null,
    expiresAt: entry.expiresAt ?? null,
    actorId: entry.actorId ?? null,
    sourceSurface: entry.sourceSurface ?? null,
    origin: entry.origin,
    timestamp: entry.timestamp,
    reason: entry.reason ?? null,
    previousHash: entry.previousHash,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

export class RiskPolicyAuditLedger {
  private readonly ledgerPath: string;
  private readonly now: () => Date;
  private readonly fsImpl: Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync' | 'renameSync'>;

  constructor(options: RiskPolicyAuditLedgerOptions = {}) {
    const root = path.resolve(options.projectRoot || process.cwd());
    this.ledgerPath = options.ledgerPath
      || path.join(root, 'data', 'runtime', 'policy', 'risk-policy-audit.json');
    this.now = options.now || (() => new Date());
    this.fsImpl = options.fs || {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
      renameSync: fs.renameSync.bind(fs),
    };
  }

  public getLedgerPath(): string {
    return this.ledgerPath;
  }

  public append(input: {
    eventType: RiskPolicyAuditEventKind;
    category: string;
    posture?: string;
    previousPosture?: string;
    expiresAt?: string | null;
    actorId?: string | null;
    sourceSurface?: string | null;
    origin?: 'operator' | 'agent' | 'system';
    reason?: string | null;
  }): RiskPolicyAuditEntry {
    const entries = this.readAll();
    const last = entries.length > 0 ? entries[entries.length - 1] : null;
    const draft: Omit<RiskPolicyAuditEntry, 'entryHash'> = {
      sequence: last ? last.sequence + 1 : 1,
      eventType: input.eventType,
      category: redactSecretValue(String(input.category || 'unknown')),
      posture: input.posture ? redactSecretValue(String(input.posture)) : undefined,
      previousPosture: input.previousPosture ? redactSecretValue(String(input.previousPosture)) : undefined,
      expiresAt: input.expiresAt ?? null,
      actorId: input.actorId ? redactSecretValue(String(input.actorId)) : null,
      sourceSurface: input.sourceSurface ? redactSecretValue(String(input.sourceSurface)) : null,
      origin: input.origin || 'operator',
      timestamp: this.now().toISOString(),
      reason: input.reason ? redactSecretValue(String(input.reason)) : null,
      previousHash: last ? last.entryHash : GENESIS_HASH,
    };
    const entry: RiskPolicyAuditEntry = { ...draft, entryHash: computeEntryHash(draft) };
    entries.push(entry);
    this.writeAll(entries);
    return entry;
  }

  public tail(limit = 25): RiskPolicyAuditEntry[] {
    const entries = this.readAll();
    return entries.slice(-Math.max(1, limit));
  }

  public verify(): RiskPolicyAuditVerification {
    const entries = this.readAll();
    if (entries.length === 0) {
      return {
        valid: true,
        entryCount: 0,
        firstSequence: null,
        lastSequence: null,
        brokenAtSequence: null,
        reason: 'Ledger is empty.',
      };
    }
    let previousHash: string = GENESIS_HASH;
    let expectedSequence = entries[0].sequence;
    for (const entry of entries) {
      if (entry.sequence !== expectedSequence) {
        return {
          valid: false,
          entryCount: entries.length,
          firstSequence: entries[0].sequence,
          lastSequence: entries[entries.length - 1].sequence,
          brokenAtSequence: entry.sequence,
          reason: `Sequence gap or reorder at ${entry.sequence}.`,
        };
      }
      if (entry.previousHash !== previousHash) {
        return {
          valid: false,
          entryCount: entries.length,
          firstSequence: entries[0].sequence,
          lastSequence: entries[entries.length - 1].sequence,
          brokenAtSequence: entry.sequence,
          reason: `Hash chain breaks at sequence ${entry.sequence}: previousHash does not match the prior entry hash.`,
        };
      }
      const recomputed = computeEntryHash(entry);
      if (recomputed !== entry.entryHash) {
        return {
          valid: false,
          entryCount: entries.length,
          firstSequence: entries[0].sequence,
          lastSequence: entries[entries.length - 1].sequence,
          brokenAtSequence: entry.sequence,
          reason: `Entry content hash mismatch at sequence ${entry.sequence}: the entry was modified after it was written.`,
        };
      }
      previousHash = entry.entryHash;
      expectedSequence += 1;
    }
    return {
      valid: true,
      entryCount: entries.length,
      firstSequence: entries[0].sequence,
      lastSequence: entries[entries.length - 1].sequence,
      brokenAtSequence: null,
      reason: 'Hash chain is intact; no entry was modified or removed.',
    };
  }

  private readAll(): RiskPolicyAuditEntry[] {
    if (!this.fsImpl.existsSync(this.ledgerPath)) return [];
    try {
      const raw = JSON.parse(this.fsImpl.readFileSync(this.ledgerPath, 'utf8')) as unknown;
      if (!Array.isArray(raw)) return [];
      return raw.filter((entry): entry is RiskPolicyAuditEntry =>
        Boolean(entry && typeof entry === 'object' && typeof (entry as RiskPolicyAuditEntry).entryHash === 'string'));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`[risk-policy-audit] failed to read ledger: ${message}`);
      return [];
    }
  }

  private writeAll(entries: RiskPolicyAuditEntry[]): void {
    const dir = path.dirname(this.ledgerPath);
    this.fsImpl.mkdirSync(dir, { recursive: true });
    const temporaryPath = `${this.ledgerPath}.${process.pid}.tmp`;
    this.fsImpl.writeFileSync(temporaryPath, JSON.stringify(entries, null, 2));
    this.fsImpl.renameSync(temporaryPath, this.ledgerPath);
  }
}
