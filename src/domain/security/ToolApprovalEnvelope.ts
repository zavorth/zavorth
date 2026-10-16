import { createHmac, timingSafeEqual } from 'node:crypto';
import { resolveToolApprovalSigningKey } from './ApprovalSigningKeyService.js';
import { logger } from '../../logger.js';export type ToolSecurityApprovalEnvelope = {
  kind: 'tool-security-approval';
  version: 1;
  approved: true;
  toolName: string;
  argsHash: string;
  issuedAt: string;
  expiresAt: string | null;
  approvalId: string | null;
  approvedBy: string | null;
  signature: string;
  /** Signed resource limits (ADR C); absent on legacy v1 envelopes. */
  resourceBounds?: ToolResourceBounds;
};

export type ToolSecurityBatchApprovalEnvelope = {
  kind: 'tool-security-approval';
  version: 1;
  approved: true;
  toolName: string;
  argsHash: string;
  issuedAt: string;
  expiresAt: string | null;
  approvalId: string | null;
  approvedBy: string | null;
  signature: string;
  allowedToolNames: string[];
  /** Signed resource limits (ADR C); absent on legacy v1 envelopes. */
  resourceBounds?: ToolResourceBounds;
};

/**
 * Approval validity, structurally compatible with the Phase 1 mandate
 * vigency value object (WorkspaceTaskMandateService.MandateVigency):
 * - `timestamp` — valid until a fixed epoch;
 * - `duration` — valid for a fixed window after issuance;
 * - `until_revoked` — no time-based expiry; revocation lives upstream.
 */
export type ToolApprovalVigency =
  | { kind: 'timestamp'; at: number }
  | { kind: 'duration'; ms: number }
  | { kind: 'until_revoked' };

/**
 * Signed resource limits carried by an approval envelope (ADR C): the
 * envelope authorizes an operation by its blast-radius limits — allowed
 * directory globs, capability tags derived from the approved scope (never
 * literal tool names) and a numeric call quota — instead of raw arguments.
 */
export type ToolResourceBounds = {
  allowedDirectoryGlobs: string[];
  allowedCapabilityTags: string[];
  callCap: number;
  vigency: ToolApprovalVigency;
};

export type ToolSecurityApprovalVerification = {
  ok: boolean;
  reason: string;
};

const MAX_ALLOWED_DIRECTORY_GLOBS = 64;
const MAX_ALLOWED_CAPABILITY_TAGS = 32;

/** Strict boundary validation for a vigency value; null on any malformation. */
export function parseToolApprovalVigency(value: unknown): ToolApprovalVigency | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (record.kind === 'until_revoked') {
    return { kind: 'until_revoked' };
  }
  if (record.kind === 'timestamp') {
    const at = Number(record.at);
    if (!Number.isFinite(at) || at <= 0) {
      return null;
    }
    return { kind: 'timestamp', at: Math.round(at) };
  }
  if (record.kind === 'duration') {
    const ms = Number(record.ms);
    if (!Number.isFinite(ms) || ms <= 0) {
      return null;
    }
    return { kind: 'duration', ms: Math.round(ms) };
  }
  return null;
}

/**
 * Strict boundary validation for resource bounds; null on any malformation.
 * Empty glob/tag lists are valid: they authorize nothing on that axis
 * (fail-closed), while `callCap` must be a positive integer.
 */
export function parseToolResourceBounds(value: unknown): ToolResourceBounds | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const allowedDirectoryGlobs = parseTrimmedStringList(record.allowedDirectoryGlobs, MAX_ALLOWED_DIRECTORY_GLOBS);
  if (!allowedDirectoryGlobs) {
    return null;
  }
  const allowedCapabilityTags = parseTrimmedStringList(record.allowedCapabilityTags, MAX_ALLOWED_CAPABILITY_TAGS);
  if (!allowedCapabilityTags) {
    return null;
  }
  const callCap = Number(record.callCap);
  if (!Number.isFinite(callCap) || callCap < 1 || Math.round(callCap) !== callCap) {
    return null;
  }
  const vigency = parseToolApprovalVigency(record.vigency);
  if (!vigency) {
    return null;
  }
  return {
    allowedDirectoryGlobs,
    allowedCapabilityTags,
    callCap: Math.round(callCap),
    vigency,
  };
}

/**
 * Resolves the effective expiry epoch for a vigency relative to issuance.
 * `until_revoked` resolves to null: the envelope never self-expires.
 */
export function resolveVigencyExpiryMs(vigency: ToolApprovalVigency, issuedAtMs: number): number | null {
  if (vigency.kind === 'until_revoked') {
    return null;
  }
  if (vigency.kind === 'timestamp') {
    return vigency.at;
  }
  return issuedAtMs + vigency.ms;
}

function parseTrimmedStringList(value: unknown, maxEntries: number): string[] | null {
  if (!Array.isArray(value) || value.length > maxEntries) {
    return null;
  }
  const entries: string[] = [];
  for (const entry of value) {
    const normalized = String(entry ?? '').trim();
    if (!normalized) {
      return null;
    }
    if (!entries.includes(normalized)) {
      entries.push(normalized);
    }
  }
  return entries;
}

const APPROVAL_METADATA_KEYS = new Set([
  'approval',
  'approved',
  'confirmed',
  'securityApproval',
  'securityApprovalSignature',
  'securityConfirmed',
  'userConfirmed',
]);

export function createToolSecurityApprovalEnvelope(input: {
  toolName: string;
  args: unknown;
  approvalId?: string | null;
  approvedBy?: string | null;
  ttlMs?: number | null;
  now?: Date;
  allowedToolNames?: string[];
  resourceBounds?: ToolResourceBounds | null;
}): ToolSecurityApprovalEnvelope {
  const now = input.now || new Date();
  const ttlMs = input.ttlMs === undefined ? 5 * 60 * 1000 : input.ttlMs;
  const resourceBounds = resolveCreatorResourceBounds(input.resourceBounds);
  const expiresAt = resourceBounds
    ? resolveVigencyExpiryMs(resourceBounds.vigency, now.getTime())
    : ttlMs && ttlMs > 0
      ? now.getTime() + ttlMs
      : null;
  const unsigned = {
    kind: 'tool-security-approval' as const,
    version: 1 as const,
    approved: true as const,
    toolName: normalizeToolName(input.toolName),
    argsHash: hashToolApprovalArgs(input.toolName, input.args),
    issuedAt: now.toISOString(),
    expiresAt: expiresAt === null ? null : new Date(expiresAt).toISOString(),
    approvalId: normalizeNullable(input.approvalId),
    approvedBy: normalizeNullable(input.approvedBy),
    ...(input.allowedToolNames && input.allowedToolNames.length > 0
      ? { allowedToolNames: input.allowedToolNames.map(normalizeToolName) }
      : {}),
    ...(resourceBounds ? { resourceBounds } : {}),
  };

  return {
    ...unsigned,
    signature: signApprovalPayload(unsigned),
  };
}

export function createToolSecurityBatchApprovalEnvelope(input: {
  plan: Array<{ toolName: string; args: unknown }>;
  approvalId?: string | null;
  approvedBy?: string | null;
  ttlMs?: number | null;
  now?: Date;
  resourceBounds?: ToolResourceBounds | null;
}): ToolSecurityBatchApprovalEnvelope {
  const now = input.now || new Date();
  const ttlMs = input.ttlMs === undefined ? 5 * 60 * 1000 : input.ttlMs;
  const resourceBounds = resolveCreatorResourceBounds(input.resourceBounds);
  const expiresAt = resourceBounds
    ? resolveVigencyExpiryMs(resourceBounds.vigency, now.getTime())
    : ttlMs && ttlMs > 0
      ? now.getTime() + ttlMs
      : null;
  const allowedToolNames = input.plan.map((entry) => normalizeToolName(entry.toolName));
  const planHash = createHmac('sha256', signingKey())
    .update(input.plan.map((entry) => `${normalizeToolName(entry.toolName)}:${hashToolApprovalArgs(entry.toolName, entry.args)}`).join('|'))
    .digest('hex');
  const unsigned = {
    kind: 'tool-security-approval' as const,
    version: 1 as const,
    approved: true as const,
    toolName: normalizeToolName('__batch__'),
    argsHash: planHash,
    issuedAt: now.toISOString(),
    expiresAt: expiresAt === null ? null : new Date(expiresAt).toISOString(),
    approvalId: normalizeNullable(input.approvalId),
    approvedBy: normalizeNullable(input.approvedBy),
    allowedToolNames,
    ...(resourceBounds ? { resourceBounds } : {}),
  };

  return {
    ...unsigned,
    signature: signApprovalPayload(unsigned),
  };
}

export function verifyToolSecurityBatchApprovalEnvelope(input: {
  plan: Array<{ toolName: string; args: unknown }>;
  envelope: unknown;
  now?: Date;
}): ToolSecurityApprovalVerification {
  const envelope = readApprovalEnvelope(input.envelope);
  if (!envelope) {
    return { ok: false, reason: 'missing-or-invalid-approval-envelope' };
  }

  const batchEnvelope = envelope as ToolSecurityBatchApprovalEnvelope;
  const allowedToolNames = Array.isArray(batchEnvelope.allowedToolNames) ? batchEnvelope.allowedToolNames : [];
  if (allowedToolNames.length === 0) {
    return { ok: false, reason: 'batch-envelope-missing-tool-names' };
  }

  const batchPlan = input.plan.map((entry) => ({
    toolName: normalizeToolName(entry.toolName),
    args: entry.args,
  }));
  for (const item of batchPlan) {
    if (!allowedToolNames.includes(item.toolName)) {
      return { ok: false, reason: 'batch-tool-not-in-plan' };
    }
  }
  const expectedHash = createHmac('sha256', signingKey())
    .update(batchPlan.map((entry) => `${entry.toolName}:${hashToolApprovalArgs(entry.toolName, entry.args)}`).join('|'))
    .digest('hex');
  if (batchEnvelope.argsHash !== expectedHash) {
    return { ok: false, reason: 'batch-args-mismatch' };
  }
  // Signed call caps bound the whole plan: a plan longer than the quota can
  // never fit inside the approved budget, so it fails closed up front.
  if (batchEnvelope.resourceBounds && input.plan.length > batchEnvelope.resourceBounds.callCap) {
    return { ok: false, reason: 'batch-call-cap-exceeded' };
  }
  if (batchEnvelope.expiresAt) {
    const now = input.now || new Date();
    const expiresAt = Date.parse(batchEnvelope.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt < now.getTime()) {
      return { ok: false, reason: 'approval-expired' };
    }
  }

  const { signature, ...unsigned } = batchEnvelope;
  const expected = signApprovalPayload(unsigned);
  if (!safeEqualHex(signature, expected)) {
    return { ok: false, reason: 'approval-signature-invalid' };
  }
  return { ok: true, reason: 'batch-approval-verified' };
}

export function verifyToolSecurityApprovalEnvelope(input: {
  toolName: string;
  args: unknown;
  envelope: unknown;
  now?: Date;
}): ToolSecurityApprovalVerification {
  const envelope = readApprovalEnvelope(input.envelope);
  if (!envelope) {
    return { ok: false, reason: 'missing-or-invalid-approval-envelope' };
  }
  if (envelope.toolName !== normalizeToolName(input.toolName)) {
    return { ok: false, reason: 'approval-tool-mismatch' };
  }
  if (envelope.argsHash !== hashToolApprovalArgs(input.toolName, input.args)) {
    return { ok: false, reason: 'approval-args-mismatch' };
  }
  if (envelope.expiresAt) {
    const now = input.now || new Date();
    const expiresAt = Date.parse(envelope.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt < now.getTime()) {
      return { ok: false, reason: 'approval-expired' };
    }
  }

  const { signature, ...unsigned } = envelope;
  const expected = signApprovalPayload(unsigned);
  if (!safeEqualHex(signature, expected)) {
    return { ok: false, reason: 'approval-signature-invalid' };
  }

  return { ok: true, reason: 'approval-verified' };
}

export function extractToolSecurityApprovalEnvelope(
  args: Record<string, unknown>,
  metadata: Record<string, unknown>,
): unknown {
  return metadata.securityApproval || metadata.approval || args.securityApproval || args.approval || null;
}

/**
 * Parses an envelope value into its typed shape (single or batch) or null.
 * Corrupt resource bounds invalidate the whole envelope (fail-closed).
 */
export function readToolApprovalEnvelope(
  value: unknown,
): ToolSecurityApprovalEnvelope | ToolSecurityBatchApprovalEnvelope | null {
  return readApprovalEnvelope(value);
}

/** Returns the signed resource bounds carried by an envelope, or null. */
export function describeToolResourceBounds(envelope: unknown): ToolResourceBounds | null {
  return readApprovalEnvelope(envelope)?.resourceBounds ?? null;
}

/**
 * Verifies only the envelope's signed integrity (shape + HMAC signature),
 * without reference to any tool or plan. Used by call-a-call enforcement
 * to trust bounds claims on the hot path.
 */
export function verifyToolSecurityApprovalEnvelopeIntegrity(input: {
  envelope: unknown;
}): ToolSecurityApprovalVerification {
  const envelope = readApprovalEnvelope(input.envelope);
  if (!envelope) {
    return { ok: false, reason: 'missing-or-invalid-approval-envelope' };
  }
  const { signature, ...unsigned } = envelope;
  return safeEqualHex(signature, signApprovalPayload(unsigned))
    ? { ok: true, reason: 'approval-verified' }
    : { ok: false, reason: 'approval-signature-invalid' };
}

function resolveCreatorResourceBounds(value: ToolResourceBounds | null | undefined): ToolResourceBounds | null {
  if (value === undefined || value === null) {
    return null;
  }
  const parsed = parseToolResourceBounds(value);
  if (!parsed) {
    throw new Error('Invalid resource bounds for approval envelope: allowedDirectoryGlobs, allowedCapabilityTags, callCap and vigency are required.');
  }
  return parsed;
}

export function hashToolApprovalArgs(toolName: string, args: unknown): string {
  return createHmac('sha256', signingKey())
    .update(normalizeToolName(toolName))
    .update('\n')
    .update(stableStringify(stripApprovalMetadata(args)))
    .digest('hex');
}

function readApprovalEnvelope(value: unknown): ToolSecurityApprovalEnvelope | ToolSecurityBatchApprovalEnvelope | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (
    record.kind !== 'tool-security-approval'
    || record.version !== 1
    || record.approved !== true
    || typeof record.toolName !== 'string'
    || typeof record.argsHash !== 'string'
    || typeof record.issuedAt !== 'string'
    || typeof record.signature !== 'string'
  ) {
    return null;
  }

  const allowedToolNames = Array.isArray(record.allowedToolNames)
    ? (record.allowedToolNames as unknown[]).map(normalizeToolName).filter(Boolean)
    : undefined;

  // Fail-closed: an envelope that claims resource bounds but carries a
  // malformed bounds object cannot authorize anything.
  const resourceBounds = record.resourceBounds === undefined || record.resourceBounds === null
    ? undefined
    : parseToolResourceBounds(record.resourceBounds);
  if (resourceBounds === null) {
    return null;
  }

  const base: ToolSecurityApprovalEnvelope = {
    kind: 'tool-security-approval',
    version: 1,
    approved: true,
    toolName: normalizeToolName(record.toolName),
    argsHash: record.argsHash,
    issuedAt: record.issuedAt,
    expiresAt: typeof record.expiresAt === 'string' ? record.expiresAt : null,
    approvalId: normalizeNullable(record.approvalId),
    approvedBy: normalizeNullable(record.approvedBy),
    signature: record.signature,
    ...(resourceBounds ? { resourceBounds } : {}),
  };

  if (allowedToolNames && allowedToolNames.length > 0) {
    return {
      ...base,
      allowedToolNames,
    } as ToolSecurityBatchApprovalEnvelope;
  }
  return base;
}

function stripApprovalMetadata(value: unknown, seen = new WeakSet<object>()): unknown {
  if (!value || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((entry) => stripApprovalMetadata(entry, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (APPROVAL_METADATA_KEYS.has(key)) {
      continue;
    }
    const stripped = stripApprovalMetadata(entry, seen);
    if (key === 'metadata' && isEmptyRecord(stripped)) {
      continue;
    }
    output[key] = stripped;
  }
  return output;
}

function signApprovalPayload(payload: Omit<ToolSecurityApprovalEnvelope, 'signature'>): string {
  return createHmac('sha256', signingKey())
    .update(stableStringify(payload))
    .digest('hex');
}

function signingKey(): string {
  return resolveToolApprovalSigningKey();
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) =>
    `${JSON.stringify(key)}:${stableStringify(record[key])}`,
  ).join(',')}}`;
}

function normalizeToolName(value: unknown): string {
  return String(value || '').trim().toLowerCase();
}

function normalizeNullable(value: unknown): string | null {
  const normalized = String(value || '').trim();
  return normalized || null;
}

function isEmptyRecord(value: unknown): boolean {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0);
}

function safeEqualHex(left: string, right: string): boolean {
  try {
    const leftBuffer = Buffer.from(left, 'hex');
    const rightBuffer = Buffer.from(right, 'hex');
    return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
  } catch (error: unknown) {logger.warn('[Approval Envelope] operation failed', error); return false; }
}
