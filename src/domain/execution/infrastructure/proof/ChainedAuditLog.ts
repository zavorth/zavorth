import { resolveToolApprovalSigningKey } from '../../../domain/security/ApprovalSigningKeyService.js';
import { redactSecretText } from '../../../domain/security/SecretRedactionService.js';
import {
  AUDIT_CHAIN_GENESIS_HASH,
  buildChainedEntry,
  verifyChainIntegrity,
  type AuditChainPayload,
  type ChainedAuditEntry,
  type ChainIntegrityReport,
} from './AuditHashChain.js';
import { SqliteAuditChainStore } from './SqliteAuditChainStore.js';

export interface AuditChainAppendInput {
  readonly eventType: string;
  readonly workspaceId: string;
  readonly lineage?: readonly string[];
  readonly data?: Record<string, unknown>;
}

export interface AuditReadProjection {
  readonly sequence: number;
  readonly eventType: string;
  readonly workspaceId: string;
  readonly timestamp: string;
  readonly title: string;
  readonly summary: string;
}

export interface ChainedAuditLogDeps {
  store: SqliteAuditChainStore;
  signingKey?: () => string;
  now?: () => Date;
}

/**
 * Unified cryptographically-chained audit log (Phase 5). Absorbs the
 * receipt-integrity digest pattern and the transactional-ledger HMAC
 * pattern into one hash-chained, HMAC-signed SQLite trail — no fourth
 * logging system is created; existing readers keep working untouched.
 *
 * Hot-path rule: chainAppend never blocks on disk. Entries land in an
 * in-memory buffer and flush asynchronously (microtask); close() drains
 * the buffer synchronously so session end guarantees durability.
 * Every payload is DLP-sanitized BEFORE hashing, so the database never
 * holds plaintext secrets.
 */
export class ChainedAuditLog {
  private readonly store: SqliteAuditChainStore;
  private readonly signingKey: () => string;
  private readonly now: () => Date;
  private readonly buffer: ChainedAuditEntry[] = [];
  private nextSequence: number;
  private lastHash: string;
  private flushScheduled = false;
  private closed = false;

  public constructor(deps: ChainedAuditLogDeps) {
    this.store = deps.store;
    this.signingKey = deps.signingKey ?? resolveToolApprovalSigningKey;
    this.now = deps.now ?? (() => new Date());
    const existing = this.store.listAll();
    this.nextSequence = existing.length + 1;
    this.lastHash = existing.length > 0 ? existing[existing.length - 1].entryHash : AUDIT_CHAIN_GENESIS_HASH;
  }

  public chainAppend(input: AuditChainAppendInput): ChainedAuditEntry {
    this.assertOpen();
    const payload: AuditChainPayload = {
      eventType: input.eventType.trim(),
      workspaceId: input.workspaceId.trim(),
      lineage: [...(input.lineage ?? [])],
      timestamp: this.now().toISOString(),
      data: sanitizeAuditData(input.data ?? {}) as Record<string, unknown>,
    };
    if (!payload.eventType || !payload.workspaceId) {
      throw new Error('Audit chain entries require eventType and workspaceId (fail-closed: refusing anonymous entries).');
    }
    const entry = buildChainedEntry({
      sequence: this.nextSequence,
      prevHash: this.lastHash,
      payload,
      signingKey: this.signingKey(),
    });
    this.nextSequence += 1;
    this.lastHash = entry.entryHash;
    this.buffer.push(entry);
    this.scheduleFlush();
    return entry;
  }

  /** Drains the buffer synchronously; guaranteed on close(). */
  public flush(): void {
    if (this.buffer.length === 0) {
      return;
    }
    const batch = this.buffer.splice(0, this.buffer.length);
    this.store.insertBatch(batch);
  }

  public close(): void {
    if (this.closed) {
      return;
    }
    this.flush();
    this.closed = true;
    this.store.close();
  }

  public async verifyChainIntegrity(): Promise<ChainIntegrityReport> {
    this.flush();
    return verifyChainIntegrity(this.store.listAll(), this.signingKey());
  }

  public listChain(): ChainedAuditEntry[] {
    this.flush();
    return this.store.listAll();
  }

  /**
   * Decoupled read projection: surfaces (CLI audit, Control Web,
   * Desktop) consume these read models instead of raw rows. Existing
   * readers keep working untouched; adoption is phased per surface.
   */
  public projectToReadModels(): AuditReadProjection[] {
    return this.listChain().map((entry) => ({
      sequence: entry.sequence,
      eventType: entry.eventType,
      workspaceId: entry.workspaceId,
      timestamp: entry.timestamp,
      title: `[audit:${entry.sequence}] ${entry.eventType}`,
      summary: `workspace "${entry.workspaceId}" · lineage ${entry.lineage.length} link(s) · hash ${entry.entryHash.slice(0, 12)}`,
    }));
  }

  private scheduleFlush(): void {
    if (this.flushScheduled) {
      return;
    }
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      if (!this.closed) {
        this.flush();
      }
    });
  }

  private assertOpen(): void {
    if (this.closed) {
      throw new Error('Audit chain log is closed (fail-closed: refusing appends after session end).');
    }
  }
}

/** Deep DLP sanitizer: every string in the payload passes the canonical redactor. */
export function sanitizeAuditData(value: unknown): unknown {
  if (typeof value === 'string') {
    return redactSecretText(value);
  }
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeAuditData(entry));
  }
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      output[key] = sanitizeAuditData(entry);
    }
    return output;
  }
  return value;
}
