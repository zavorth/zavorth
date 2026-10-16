import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Canonical hash-chained audit primitives (Phase 5). Pure functions over
 * text: no I/O, no LLM, no word lists. Every chain entry carries a strict
 * monotonic sequence, the SHA-256 of its canonical payload, the previous
 * entry hash (genesis block uses a fixed hash) and an HMAC signature.
 * Any 1-byte tampering breaks either the entry hash, the next link, or
 * the signature — all detectable by verifyChainIntegrity.
 */

export const AUDIT_CHAIN_GENESIS_HASH =
  'GENESIS:zavorth-unified-audit-trail:v1';

export interface AuditChainPayload {
  readonly eventType: string;
  readonly workspaceId: string;
  readonly lineage: readonly string[];
  readonly timestamp: string;
  readonly data: Record<string, unknown>;
}

export interface ChainedAuditEntry {
  readonly sequence: number;
  readonly prevHash: string;
  readonly timestamp: string;
  readonly eventType: string;
  readonly workspaceId: string;
  readonly lineage: readonly string[];
  readonly payload: Record<string, unknown>;
  readonly entryHash: string;
  readonly signature: string;
}

export interface ChainIntegrityReport {
  readonly valid: boolean;
  readonly brokenAtSequence?: number;
  readonly reason?: string;
}

export function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableJson(entry)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
    .join(',')}}`;
}

export function hashEntryPayload(canonicalPayload: string): string {
  return createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');
}

export function signEntryHash(entryHash: string, signingKey: string): string {
  return createHmac('sha256', signingKey).update(entryHash, 'utf8').digest('hex');
}

export function buildChainedEntry(input: {
  sequence: number;
  prevHash: string;
  payload: AuditChainPayload;
  signingKey: string;
}): ChainedAuditEntry {
  if (!Number.isInteger(input.sequence) || input.sequence < 1) {
    throw new Error('Audit chain sequence must be a positive integer (fail-closed: refusing unsequenced entry).');
  }
  const canonicalPayload = stableJson({
    eventType: input.payload.eventType,
    workspaceId: input.payload.workspaceId,
    lineage: [...input.payload.lineage],
    timestamp: input.payload.timestamp,
    data: input.payload.data,
  });
  const entryHash = hashEntryPayload(
    stableJson({
      sequence: input.sequence,
      prevHash: input.prevHash,
      payload: canonicalPayload,
    }),
  );
  return {
    sequence: input.sequence,
    prevHash: input.prevHash,
    timestamp: input.payload.timestamp,
    eventType: input.payload.eventType,
    workspaceId: input.payload.workspaceId,
    lineage: [...input.payload.lineage],
    payload: input.payload.data,
    entryHash,
    signature: signEntryHash(entryHash, input.signingKey),
  };
}

/**
 * Verifies a full ordered chain: genesis link, per-entry hash recompute,
 * prevHash linkage and HMAC signatures. Returns the first broken
 * sequence, or a clean bill.
 */
export function verifyChainIntegrity(
  entries: readonly ChainedAuditEntry[],
  signingKey: string,
): ChainIntegrityReport {
  const ordered = [...entries].sort((a, b) => a.sequence - b.sequence);
  for (let index = 0; index < ordered.length; index += 1) {
    const entry = ordered[index];
    if (entry.sequence !== index + 1) {
      return { valid: false, brokenAtSequence: entry.sequence, reason: 'non-monotonic sequence' };
    }
    const expectedPrev = index === 0 ? AUDIT_CHAIN_GENESIS_HASH : ordered[index - 1].entryHash;
    if (entry.prevHash !== expectedPrev) {
      return { valid: false, brokenAtSequence: entry.sequence, reason: 'prev-hash link broken' };
    }
    const recomputed = buildChainedEntry({
      sequence: entry.sequence,
      prevHash: entry.prevHash,
      payload: {
        eventType: entry.eventType,
        workspaceId: entry.workspaceId,
        lineage: [...entry.lineage],
        timestamp: entry.timestamp,
        data: { ...(entry.payload as Record<string, unknown>) },
      },
      signingKey,
    });
    if (recomputed.entryHash !== entry.entryHash) {
      return { valid: false, brokenAtSequence: entry.sequence, reason: 'entry hash mismatch (content tampered)' };
    }
    if (!safeEqualHex(recomputed.signature, entry.signature)) {
      return { valid: false, brokenAtSequence: entry.sequence, reason: 'HMAC signature mismatch' };
    }
  }
  return { valid: true };
}

function safeEqualHex(left: string, right: string): boolean {
  try {
    const leftBuffer = Buffer.from(left, 'hex');
    const rightBuffer = Buffer.from(right, 'hex');
    return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
  } catch {
    return false;
  }
}
