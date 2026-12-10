import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { redactSecretValue, redactSecretText } from '../../domain/security/SecretRedactionService.js';
import { logger } from '../../logger.js';

/**
 * Append-only tamper-evident audit ledger for configuration changes.
 *
 * Every config write — conversational, CLI, dashboard or autonomy — appends
 * one entry whose hash chains to the previous entry, so any after-the-fact
 * edit, removal or reorder breaks verification. Values are redacted before
 * hashing: secrets never enter the ledger, not even hashed content of secrets.
 */

export const CONFIG_AUDIT_LEDGER_VERSION = 'config-audit/v1' as const;

export type ConfigAuditEventKind =
  | 'config.set'
  | 'config.apply'
  | 'config.rollback'
  | 'config.external.detected'
  | 'config.concession.granted'
  | 'config.concession.revoked'
  | 'config.autonomy.granted'
  | 'config.autonomy.revoked'
  | 'config.approval.issued'
  | 'config.approval.consumed';

export type ConfigAuditEntry = {
  sequence: number;
  eventType: ConfigAuditEventKind;
  field: string;
  previousValue?: string;
  newValue?: string;
  channel: 'conversation' | 'cli' | 'dashboard' | 'api' | 'system';
  actorId: string | null;
  sourceSurface: string | null;
  origin: 'operator' | 'agent' | 'system';
  approvalTicketId: string | null;
  timestamp: string;
  reason: string | null;
  entryHash: string;
  previousHash: string;
};

export type ConfigAuditVerification = {
  valid: boolean;
  entryCount: number;
  firstSequence: number | null;
  lastSequence: number | null;
  brokenAtSequence: number | null;
  reason: string;
};

export type ConfigAuditLedgerOptions = {
  projectRoot?: string;
  ledgerPath?: string;
  now?: () => Date;
  fs?: Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync' | 'renameSync'>;
};

export type ConfigAuditAppendInput = {
  eventType: ConfigAuditEventKind;
  field: string;
  previousValue?: string | null;
  newValue?: string | null;
  channel: ConfigAuditEntry['channel'];
  actorId?: string | null;
  sourceSurface?: string | null;
  origin?: 'operator' | 'agent' | 'system';
  approvalTicketId?: string | null;
  reason?: string | null;
};

const GENESIS_HASH = 'genesis';

function computeEntryHash(entry: Omit<ConfigAuditEntry, 'entryHash'>): string {
  const canonical = JSON.stringify({
    sequence: entry.sequence,
    eventType: entry.eventType,
    field: entry.field,
    previousValue: entry.previousValue ?? null,
    newValue: entry.newValue ?? null,
    channel: entry.channel,
    actorId: entry.actorId,
    sourceSurface: entry.sourceSurface,
    origin: entry.origin,
    approvalTicketId: entry.approvalTicketId,
    timestamp: entry.timestamp,
    reason: entry.reason,
    previousHash: entry.previousHash,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

export class ConfigAuditLedger {
  private readonly ledgerPath: string;
  private readonly now: () => Date;
  private readonly fsImpl: Pick<typeof fs, 'existsSync' | 'mkdirSync' | 'readFileSync' | 'writeFileSync' | 'renameSync'>;

  constructor(options: ConfigAuditLedgerOptions = {}) {
    const root = path.resolve(options.projectRoot || process.cwd());
    this.ledgerPath = options.ledgerPath
      || path.join(root, 'data', 'runtime', 'policy', 'config-audit.json');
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

  public append(input: ConfigAuditAppendInput): ConfigAuditEntry {
    const entries = this.readAll();
    const last = entries.length > 0 ? entries[entries.length - 1] : null;
    const draft: Omit<ConfigAuditEntry, 'entryHash'> = {
      sequence: last ? last.sequence + 1 : 1,
      eventType: input.eventType,
      field: redactSecretValue(String(input.field || 'unknown')),
      previousValue: input.previousValue != null ? redactSecretText(redactSecretValue(String(input.previousValue))) : undefined,
      newValue: input.newValue != null ? redactSecretText(redactSecretValue(String(input.newValue))) : undefined,
      channel: input.channel,
      actorId: input.actorId ? redactSecretText(redactSecretValue(String(input.actorId))) : null,
      sourceSurface: input.sourceSurface ? redactSecretText(redactSecretValue(String(input.sourceSurface))) : null,
      origin: input.origin || 'operator',
      approvalTicketId: input.approvalTicketId ? redactSecretValue(String(input.approvalTicketId)) : null,
      timestamp: this.now().toISOString(),
      reason: input.reason ? redactSecretText(redactSecretValue(String(input.reason))) : null,
      previousHash: last ? last.entryHash : GENESIS_HASH,
    };
    const entry: ConfigAuditEntry = { ...draft, entryHash: computeEntryHash(draft) };
    entries.push(entry);
    this.writeAll(entries);
    return entry;
  }

  public tail(limit = 25): ConfigAuditEntry[] {
    const entries = this.readAll();
    return entries.slice(-Math.max(1, limit));
  }

  public verify(): ConfigAuditVerification {
    const entries = this.readAll();
    if (entries.length === 0) {
      return { valid: true, entryCount: 0, firstSequence: null, lastSequence: null, brokenAtSequence: null, reason: 'Ledger is empty.' };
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
      if (computeEntryHash(entry) !== entry.entryHash) {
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

  private readAll(): ConfigAuditEntry[] {
    if (!this.fsImpl.existsSync(this.ledgerPath)) return [];
    try {
      const raw = JSON.parse(this.fsImpl.readFileSync(this.ledgerPath, 'utf8')) as unknown;
      if (!Array.isArray(raw)) return [];
      return raw.filter((entry): entry is ConfigAuditEntry =>
        Boolean(entry && typeof entry === 'object' && typeof (entry as ConfigAuditEntry).entryHash === 'string'));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`[config-audit] failed to read ledger: ${message}`);
      return [];
    }
  }

  private writeAll(entries: ConfigAuditEntry[]): void {
    const dir = path.dirname(this.ledgerPath);
    this.fsImpl.mkdirSync(dir, { recursive: true });
    const temporaryPath = `${this.ledgerPath}.${process.pid}.tmp`;
    this.fsImpl.writeFileSync(temporaryPath, JSON.stringify(entries, null, 2));
    this.fsImpl.renameSync(temporaryPath, this.ledgerPath);
  }
}
