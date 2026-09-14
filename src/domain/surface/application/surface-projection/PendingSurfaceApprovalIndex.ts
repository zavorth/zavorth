/**
 * Maps chat+message → pending approval so reactions / voice can resolve task id
 * without the user retyping the UUID.
 */

export interface IHashFunction {
  sha256(data: string): string;
}

export const CANONICAL_OPERATION_PAYLOAD_VERSION = '2026-09-14.canonical-operation-v1' as const;

export interface CanonicalOperationPayload {
  contractVersion: typeof CANONICAL_OPERATION_PAYLOAD_VERSION;
  tool: string;
  args: Record<string, unknown>;
  risk: string;
  workspaceId: string;
}

export type SurfaceApprovalStatus =
  | 'pending'
  | 'awaiting_feedback'
  | 'steering'
  | 'deferred'
  | 'resolved';

/**
 * Recursive canonicalization of data structures:
 * Recursively sorts all object keys alphabetically at any depth,
 * preserving arrays and primitives intact to guarantee cryptographic hash stability.
 */
export function canonicalizeValue(val: unknown): unknown {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(canonicalizeValue);
  const sortedObj: Record<string, unknown> = {};
  for (const k of Object.keys(val as Record<string, unknown>).sort()) {
    sortedObj[k] = canonicalizeValue((val as Record<string, unknown>)[k]);
  }
  return sortedObj;
}

export function computeOperationHash(
  payload: CanonicalOperationPayload,
  hasher: IHashFunction,
): string {
  const canonicalJson = JSON.stringify(canonicalizeValue(payload));
  return hasher.sha256(canonicalJson);
}

export type PendingSurfaceApprovalEntry = {
  approvalId: string;
  surface: string;
  chatId: string;
  messageId: string;
  status: SurfaceApprovalStatus;
  idempotencyKey: string;
  operationHash: string;
  highRisk?: boolean;
  numberedOptions?: string[];
  createdAt: number;
  expiresAt: number;
};

const DEFAULT_TTL_MS = 30 * 60 * 1000;
const store = new Map<string, PendingSurfaceApprovalEntry>();

function key(surface: string, chatId: string, messageId: string): string {
  return `${String(surface).toLowerCase()}::${chatId}::${messageId}`;
}

function chatKey(surface: string, chatId: string): string {
  return `${String(surface).toLowerCase()}::chat::${chatId}`;
}

const latestByChat = new Map<string, string>(); // chatKey → full key

export function registerPendingSurfaceApproval(input: {
  approvalId: string;
  surface: string;
  chatId: string | number;
  messageId: string | number;
  status?: SurfaceApprovalStatus;
  idempotencyKey?: string;
  operationHash?: string;
  payload?: CanonicalOperationPayload;
  hasher?: IHashFunction;
  highRisk?: boolean;
  numberedOptions?: string[];
  ttlMs?: number;
}): PendingSurfaceApprovalEntry {
  const surface = String(input.surface || 'plain').toLowerCase();
  const chatId = String(input.chatId);
  const messageId = String(input.messageId);
  const now = Date.now();
  const status: SurfaceApprovalStatus = input.status ?? 'pending';
  const idempotencyKey = input.idempotencyKey ?? String(input.approvalId).trim();
  let operationHash = input.operationHash ?? '';
  if (!operationHash && input.payload && input.hasher) {
    operationHash = computeOperationHash(input.payload, input.hasher);
  }
  const entry: PendingSurfaceApprovalEntry = {
    approvalId: String(input.approvalId).trim(),
    surface,
    chatId,
    messageId,
    status,
    idempotencyKey,
    operationHash,
    highRisk: Boolean(input.highRisk),
    numberedOptions: input.numberedOptions,
    createdAt: now,
    expiresAt: now + Math.max(60_000, input.ttlMs ?? DEFAULT_TTL_MS),
  };
  const k = key(surface, chatId, messageId);
  store.set(k, entry);
  latestByChat.set(chatKey(surface, chatId), k);
  pruneExpired();
  return entry;
}

export function updatePendingSurfaceApprovalStatus(input: {
  surface: string;
  chatId: string | number;
  messageId?: string | number | null;
  approvalId?: string | null;
  status: SurfaceApprovalStatus;
}): boolean {
  const surface = String(input.surface || 'plain').toLowerCase();
  const chatId = String(input.chatId);
  if (input.messageId != null && String(input.messageId).trim()) {
    const entry = store.get(key(surface, chatId, String(input.messageId)));
    if (entry) {
      entry.status = input.status;
      return true;
    }
  }
  if (input.approvalId) {
    const normalized = String(input.approvalId).trim();
    let updated = false;
    for (const entry of store.values()) {
      if (entry.surface === surface && entry.chatId === chatId && entry.approvalId === normalized) {
        entry.status = input.status;
        updated = true;
      }
    }
    if (updated) return true;
  }
  const latestKey = latestByChat.get(chatKey(surface, chatId));
  if (latestKey) {
    const entry = store.get(latestKey);
    if (entry) {
      entry.status = input.status;
      return true;
    }
  }
  return false;
}

export function resolvePendingSurfaceApproval(input: {
  surface: string;
  chatId: string | number;
  messageId?: string | number | null;
}): PendingSurfaceApprovalEntry | null {
  pruneExpired();
  const surface = String(input.surface || 'plain').toLowerCase();
  const chatId = String(input.chatId);
  if (input.messageId != null && String(input.messageId).trim()) {
    const entry = store.get(key(surface, chatId, String(input.messageId)));
    if (entry && entry.expiresAt > Date.now()) return entry;
  }
  const latestKey = latestByChat.get(chatKey(surface, chatId));
  if (!latestKey) return null;
  const entry = store.get(latestKey);
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return entry;
}

export function clearPendingSurfaceApproval(input: {
  surface: string;
  chatId: string | number;
  messageId?: string | number | null;
  approvalId?: string | null;
}): void {
  const surface = String(input.surface || 'plain').toLowerCase();
  const chatId = String(input.chatId);
  if (input.messageId != null) {
    store.delete(key(surface, chatId, String(input.messageId)));
  }
  if (input.approvalId) {
    for (const [k, entry] of store.entries()) {
      if (entry.surface === surface && entry.chatId === chatId && entry.approvalId === input.approvalId) {
        store.delete(k);
      }
    }
  }
  const ck = chatKey(surface, chatId);
  const latest = latestByChat.get(ck);
  if (latest && !store.has(latest)) {
    latestByChat.delete(ck);
  }
}

/**
 * Retires every rendered presenter of an approval across ALL surfaces. The
 * approval spine calls this when a decision lands on any surface, so taps and
 * numbered replies against stale cards elsewhere resolve to nothing instead
 * of re-executing a decision that already happened.
 */
export function clearPendingSurfaceApprovalsByApprovalId(approvalId: string): number {
  const normalized = String(approvalId || '').trim();
  if (!normalized) {
    return 0;
  }
  let removed = 0;
  for (const [k, entry] of [...store.entries()]) {
    if (entry.approvalId !== normalized) {
      continue;
    }
    store.delete(k);
    removed += 1;
    const ck = chatKey(entry.surface, entry.chatId);
    if (latestByChat.get(ck) === k) {
      latestByChat.delete(ck);
    }
  }
  return removed;
}

export function resetPendingSurfaceApprovalIndexForTests(): void {
  store.clear();
  latestByChat.clear();
}

function pruneExpired(): void {
  const now = Date.now();
  for (const [k, entry] of store.entries()) {
    if (entry.expiresAt <= now) store.delete(k);
  }
}
