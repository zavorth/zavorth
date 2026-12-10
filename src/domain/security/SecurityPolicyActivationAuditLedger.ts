import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { redactSecretText } from './SecretRedactionService.js';
import { canonicalSecurityPolicyJson } from './SecurityPolicySnapshotStore.js';
import { logger } from '../../logger.js';

export const SECURITY_POLICY_ACTIVATION_AUDIT_VERSION = 'security-policy-activation-audit/v1' as const;
const GENESIS_HASH = 'genesis';

export type SecurityPolicyActivationAuditEventType =
  | 'activation.accepted'
  | 'activation.completed'
  | 'activation.rejected';

export type SecurityPolicyActivationOrigin = 'operator' | 'agent' | 'system';
export type SecurityPolicyActivationAuditOrigin = SecurityPolicyActivationOrigin | 'unknown';

export interface SecurityPolicyActivationAuditEntry {
  sequence: number;
  eventType: SecurityPolicyActivationAuditEventType;
  actorId: string | null;
  origin: SecurityPolicyActivationAuditOrigin;
  reason: string | null;
  candidateVersion: string | null;
  currentVersion: string | null;
  candidateDigest: string | null;
  currentDigest: string | null;
  previousActiveDigest: string | null;
  approvalReference: string | null;
  approvalProofDigest: string | null;
  timestamp: string;
  entryHash: string;
  previousHash: string;
}

export interface SecurityPolicyActivationAuditVerification {
  valid: boolean;
  entryCount: number;
  brokenAtSequence: number | null;
  reason: string;
}

export interface SecurityPolicyActivationAuditFileSystem {
  existsSync(filePath: string): boolean;
  mkdirSync(directoryPath: string, options: { recursive: true }): void;
  readFileSync(filePath: string, encoding: 'utf8'): string;
  writeFileSync(
    filePath: string,
    data: string,
    options: { encoding: 'utf8'; flag: 'wx' },
  ): void;
  renameSync(oldPath: string, newPath: string): void;
  unlinkSync?(filePath: string): void;
}

export interface SecurityPolicyActivationAuditLedgerOptions {
  rootDir?: string;
  ledgerPath?: string;
  now?: () => Date;
  fs?: SecurityPolicyActivationAuditFileSystem;
}

export interface SecurityPolicyActivationAuditAppendInput {
  eventType: SecurityPolicyActivationAuditEventType;
  actorId?: string | null;
  origin: SecurityPolicyActivationAuditOrigin;
  reason?: string | null;
  candidateVersion?: string | null;
  currentVersion?: string | null;
  candidateDigest?: string | null;
  currentDigest?: string | null;
  previousActiveDigest?: string | null;
  approvalReference?: string | null;
  approvalProofDigest?: string | null;
}

function computeEntryHash(entry: Omit<SecurityPolicyActivationAuditEntry, 'entryHash'>): string {
  return createHash('sha256')
    .update(canonicalSecurityPolicyJson(entry), 'utf8')
    .digest('hex');
}

function redactNullable(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const redacted = redactSecretText(String(value)).trim();
  return redacted.length > 0 ? redacted : null;
}

function isAuditEntry(value: unknown): value is SecurityPolicyActivationAuditEntry {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entry = value as Partial<SecurityPolicyActivationAuditEntry>;
  return typeof entry.sequence === 'number'
    && (entry.eventType === 'activation.accepted'
      || entry.eventType === 'activation.completed'
      || entry.eventType === 'activation.rejected')
    && (entry.origin === 'operator' || entry.origin === 'agent' || entry.origin === 'system')
    && typeof entry.timestamp === 'string'
    && typeof entry.entryHash === 'string'
    && typeof entry.previousHash === 'string';
}

export class SecurityPolicyActivationAuditLedger {
  private readonly ledgerPath: string;
  private readonly now: () => Date;
  private readonly fsImpl: SecurityPolicyActivationAuditFileSystem;

  public constructor(options: SecurityPolicyActivationAuditLedgerOptions = {}) {
    const rootDir = path.resolve(options.rootDir || process.cwd());
    this.ledgerPath = path.resolve(
      options.ledgerPath || path.join(rootDir, 'audit', 'activation-audit.json'),
    );
    this.now = options.now || (() => new Date());
    this.fsImpl = options.fs || {
      existsSync: fs.existsSync.bind(fs),
      mkdirSync: fs.mkdirSync.bind(fs),
      readFileSync: fs.readFileSync.bind(fs),
      writeFileSync: fs.writeFileSync.bind(fs),
      renameSync: fs.renameSync.bind(fs),
      unlinkSync: fs.unlinkSync.bind(fs),
    };
  }

  public getLedgerPath(): string {
    return this.ledgerPath;
  }

  public append(input: SecurityPolicyActivationAuditAppendInput): SecurityPolicyActivationAuditEntry {
    const entries = this.readAll();
    const verification = this.verifyEntries(entries);
    if (!verification.valid) {
      throw new Error(`[SecurityPolicyActivationAuditLedger] ${verification.reason}`);
    }

    const last = entries.length > 0 ? entries[entries.length - 1] : null;
    const draft: Omit<SecurityPolicyActivationAuditEntry, 'entryHash'> = {
      sequence: last ? last.sequence + 1 : 1,
      eventType: input.eventType,
      actorId: redactNullable(input.actorId),
      origin: input.origin,
      reason: redactNullable(input.reason),
      candidateVersion: input.candidateVersion ? String(input.candidateVersion) : null,
      currentVersion: input.currentVersion ? String(input.currentVersion) : null,
      candidateDigest: input.candidateDigest ? String(input.candidateDigest) : null,
      currentDigest: input.currentDigest ? String(input.currentDigest) : null,
      previousActiveDigest: input.previousActiveDigest ? String(input.previousActiveDigest) : null,
      approvalReference: redactNullable(input.approvalReference),
      approvalProofDigest: input.approvalProofDigest ? String(input.approvalProofDigest) : null,
      timestamp: this.now().toISOString(),
      previousHash: last ? last.entryHash : GENESIS_HASH,
    };
    const entry: SecurityPolicyActivationAuditEntry = {
      ...draft,
      entryHash: computeEntryHash(draft),
    };

    this.writeAll([...entries, entry]);
    return entry;
  }

  public tail(limit = 25): SecurityPolicyActivationAuditEntry[] {
    const entries = this.readAll();
    const boundedLimit = Math.max(1, limit);
    return entries.slice(-boundedLimit);
  }

  public verify(): SecurityPolicyActivationAuditVerification {
    return this.verifyEntries(this.readAll());
  }

  private readAll(): SecurityPolicyActivationAuditEntry[] {
    if (!this.fsImpl.existsSync(this.ledgerPath)) return [];

    let parsed: unknown;
    try {
      parsed = JSON.parse(this.fsImpl.readFileSync(this.ledgerPath, 'utf8'));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`[SecurityPolicyActivationAuditLedger] Audit ledger is unreadable: ${message}`);
    }
    if (!Array.isArray(parsed) || !parsed.every(isAuditEntry)) {
      throw new Error('[SecurityPolicyActivationAuditLedger] Audit ledger has an invalid entry shape.');
    }
    return parsed;
  }

  private verifyEntries(entries: SecurityPolicyActivationAuditEntry[]): SecurityPolicyActivationAuditVerification {
    if (entries.length === 0) {
      return {
        valid: true,
        entryCount: 0,
        brokenAtSequence: null,
        reason: 'Audit ledger is empty.',
      };
    }

    let previousHash = GENESIS_HASH;
    let expectedSequence = entries[0].sequence;
    for (const entry of entries) {
      if (entry.sequence !== expectedSequence) {
        return {
          valid: false,
          entryCount: entries.length,
          brokenAtSequence: entry.sequence,
          reason: `Audit sequence changed at ${entry.sequence}.`,
        };
      }
      if (entry.previousHash !== previousHash) {
        return {
          valid: false,
          entryCount: entries.length,
          brokenAtSequence: entry.sequence,
          reason: `Audit hash chain breaks at sequence ${entry.sequence}.`,
        };
      }
      const { entryHash, ...draft } = entry;
      if (computeEntryHash(draft) !== entryHash) {
        return {
          valid: false,
          entryCount: entries.length,
          brokenAtSequence: entry.sequence,
          reason: `Audit entry ${entry.sequence} was modified after publication.`,
        };
      }
      previousHash = entryHash;
      expectedSequence += 1;
    }

    return {
      valid: true,
      entryCount: entries.length,
      brokenAtSequence: null,
      reason: 'Audit hash chain is intact.',
    };
  }

  private writeAll(entries: SecurityPolicyActivationAuditEntry[]): void {
    this.fsImpl.mkdirSync(path.dirname(this.ledgerPath), { recursive: true });
    const temporaryPath = `${this.ledgerPath}.${process.pid}.${randomUUID()}.tmp`;
    try {
      this.fsImpl.writeFileSync(temporaryPath, JSON.stringify(entries, null, 2), {
        encoding: 'utf8',
        flag: 'wx',
      });
      this.fsImpl.renameSync(temporaryPath, this.ledgerPath);
    } catch (error: unknown) {
      try {
        this.fsImpl.unlinkSync?.(temporaryPath);
      } catch (error) { logger.debug('Preserve the original publication failure.', error); }
      throw error;
    }
  }
}
