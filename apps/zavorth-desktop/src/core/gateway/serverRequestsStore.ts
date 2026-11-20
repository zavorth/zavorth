import { atom, computed } from 'nanostores';
import type {
  ApprovalScope,
  ServerRequestMap,
} from '@zavorth/gateway-client-core';

export type ApprovalServerRequestParams = ServerRequestMap['approval']['params'];
export type ApprovalResult = ServerRequestMap['approval']['result'];
export type ApprovalChoice = ApprovalResult['choice'];
export type ApprovalRequestParams = ApprovalServerRequestParams;
export type ClarifyRequestParams = ServerRequestMap['clarify']['params'];
export type ClarifyResult = ServerRequestMap['clarify']['result'];
export type SecretRequestParams = ServerRequestMap['secret']['params'];
export type SudoRequestParams = ServerRequestMap['sudo']['params'];
export type ValueResult = ServerRequestMap['sudo']['result'];

export type SupportedServerRequestMethod = 'approval' | 'clarify' | 'sudo' | 'secret';

export type PendingServerRequest =
  | {
      readonly id: string;
      readonly kind: 'approval';
      readonly sessionId: string | null;
      readonly createdAt: number;
      readonly title: string;
      readonly description: string;
      readonly toolName?: string;
      readonly command?: string;
      readonly riskLevel: 'low' | 'medium' | 'high' | 'critical';
      readonly scopeOptions: readonly ApprovalScope[];
      readonly defaultScope: ApprovalScope;
      readonly rawParams: ApprovalServerRequestParams | ApprovalRequestParams;
    }
  | {
      readonly id: string;
      readonly kind: 'clarify';
      readonly sessionId: string | null;
      readonly createdAt: number;
      readonly question: string;
      readonly options: readonly string[];
      readonly multiSelect: boolean;
      readonly rawParams: ClarifyRequestParams;
    }
  | {
      readonly id: string;
      readonly kind: 'sudo';
      readonly sessionId: string | null;
      readonly createdAt: number;
      readonly command?: string;
      readonly rawParams: SudoRequestParams;
    }
  | {
      readonly id: string;
      readonly kind: 'secret';
      readonly sessionId: string | null;
      readonly createdAt: number;
      readonly key: string;
      readonly prompt: string;
      readonly rawParams: SecretRequestParams;
    };

export class UnsupportedServerRequestError extends Error {
  readonly method: string;
  constructor(method: string) {
    super(`Unsupported gateway server request method: ${method}`);
    this.name = 'UnsupportedServerRequestError';
    this.method = method;
  }
}

export class ServerRequestCancelledError extends Error {
  readonly requestId: string;
  constructor(requestId: string, reason: string) {
    super(reason || `Server request ${requestId} was cancelled`);
    this.name = 'ServerRequestCancelledError';
    this.requestId = requestId;
  }
}

interface PendingDeferred {
  readonly request: PendingServerRequest;
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
}

const pendingDeferreds = new Map<string, PendingDeferred>();

export const serverRequestsStore = atom<readonly PendingServerRequest[]>([]);

export const activeServerRequestStore = computed(
  serverRequestsStore,
  (requests): PendingServerRequest | null => requests[0] ?? null,
);

function syncStore(): void {
  serverRequestsStore.set(Array.from(pendingDeferreds.values(), (item) => item.request));
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function extractRequestId(params: Record<string, unknown>, method: string): string {
  const rawId = params.requestId ?? params.id;
  if (typeof rawId === 'string' && rawId.trim().length > 0) {
    return rawId.trim();
  }
  const approval = asRecord(params.approval);
  if (typeof approval.id === 'string' && approval.id.trim().length > 0) {
    return approval.id.trim();
  }
  return `srvreq-${method}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildApprovalRequest(id: string, params: Record<string, unknown>): PendingServerRequest {
  const nested = asRecord(params.approval);
  const rawSession = nested.sessionId ?? params.sessionId;
  const sessionId = typeof rawSession === 'string' && rawSession.trim() ? rawSession.trim() : null;
  const risk = nested.riskLevel;
  const riskLevel =
    risk === 'low' || risk === 'medium' || risk === 'high' || risk === 'critical' ? risk : 'medium';
  const scopeOptions: readonly ApprovalScope[] = Array.isArray(nested.scopeOptions)
    ? (nested.scopeOptions as ApprovalScope[])
    : ['once', 'session'];
  const defaultScope: ApprovalScope =
    nested.defaultScope === 'once' ||
    nested.defaultScope === 'session' ||
    nested.defaultScope === 'duration' ||
    nested.defaultScope === 'always'
      ? nested.defaultScope
      : 'once';

  const command = typeof params.command === 'string' ? params.command : undefined;
  const toolName =
    typeof params.toolName === 'string'
      ? params.toolName
      : typeof nested.kind === 'string'
        ? nested.kind
        : undefined;

  return {
    id,
    kind: 'approval',
    sessionId,
    createdAt: Date.now(),
    title:
      typeof nested.title === 'string' && nested.title.trim()
        ? nested.title
        : toolName
          ? `Approve ${toolName}`
          : 'Execution Approval Required',
    description:
      typeof nested.description === 'string'
        ? nested.description
        : typeof params.description === 'string'
          ? params.description
          : command ?? '',
    ...(toolName ? { toolName } : {}),
    ...(command ? { command } : {}),
    riskLevel,
    scopeOptions,
    defaultScope,
    rawParams: params as unknown as ApprovalServerRequestParams | ApprovalRequestParams,
  };
}

function buildClarifyRequest(id: string, params: Record<string, unknown>): PendingServerRequest {
  const sessionId = typeof params.sessionId === 'string' && params.sessionId.trim() ? params.sessionId : null;
  const options = Array.isArray(params.options)
    ? params.options.filter((item): item is string => typeof item === 'string')
    : [];
  return {
    id,
    kind: 'clarify',
    sessionId,
    createdAt: Date.now(),
    question: typeof params.question === 'string' ? params.question : '',
    options,
    multiSelect: Boolean(params.multiSelect),
    rawParams: params as unknown as ClarifyRequestParams,
  };
}

function buildSudoRequest(id: string, params: Record<string, unknown>): PendingServerRequest {
  const sessionId = typeof params.sessionId === 'string' && params.sessionId.trim() ? params.sessionId : null;
  const command = typeof params.command === 'string' ? params.command : undefined;
  return {
    id,
    kind: 'sudo',
    sessionId,
    createdAt: Date.now(),
    ...(command ? { command } : {}),
    rawParams: params as unknown as SudoRequestParams,
  };
}

function buildSecretRequest(id: string, params: Record<string, unknown>): PendingServerRequest {
  const sessionId = typeof params.sessionId === 'string' && params.sessionId.trim() ? params.sessionId : null;
  return {
    id,
    kind: 'secret',
    sessionId,
    createdAt: Date.now(),
    key: typeof params.key === 'string' ? params.key : '',
    prompt: typeof params.prompt === 'string' ? params.prompt : '',
    rawParams: params as unknown as SecretRequestParams,
  };
}

function parseServerRequest(method: string, params: unknown): PendingServerRequest {
  const record = asRecord(params);
  const id = extractRequestId(record, method);
  switch (method) {
    case 'approval':
      return buildApprovalRequest(id, record);
    case 'clarify':
      return buildClarifyRequest(id, record);
    case 'sudo':
      return buildSudoRequest(id, record);
    case 'secret':
      return buildSecretRequest(id, record);
    default:
      throw new UnsupportedServerRequestError(method);
  }
}

/**
 * Registers an incoming server request and returns a promise that resolves when
 * the user or automated policy responds through `serverRequestsStore`.
 */
export function handleIncomingServerRequest(method: string, params: unknown): Promise<unknown> {
  const request = parseServerRequest(method, params);

  const previous = pendingDeferreds.get(request.id);
  if (previous) {
    pendingDeferreds.delete(request.id);
    previous.reject(new ServerRequestCancelledError(request.id, 'Superseded by re-delivered request'));
  }

  return new Promise<unknown>((resolve, reject) => {
    pendingDeferreds.set(request.id, { request, resolve, reject });
    syncStore();
  });
}

/** Resolves a pending server request with a raw protocol response payload. */
export function respondToServerRequest(id: string, result: unknown): boolean {
  const entry = pendingDeferreds.get(id);
  if (!entry) return false;
  pendingDeferreds.delete(id);
  syncStore();
  entry.resolve(result);
  return true;
}

/** Resolves a pending `approval` server request using the canonical protocol ApprovalResult contract. */
export function resolveApprovalServerRequest(
  id: string,
  resolution: {
    readonly choice: ApprovalChoice;
    readonly scope?: ApprovalScope;
    readonly customResponse?: string;
    readonly applyToAll?: boolean;
  },
): boolean {
  const entry = pendingDeferreds.get(id);
  if (!entry || entry.request.kind !== 'approval') return false;
  const scope = resolution.scope ?? entry.request.defaultScope;
  const result: ApprovalResult = {
    decision: resolution.choice,
    choice: resolution.choice,
    scope,
    ...(resolution.customResponse !== undefined ? { customResponse: resolution.customResponse } : {}),
    ...(resolution.applyToAll !== undefined ? { all: resolution.applyToAll } : {}),
  };
  return respondToServerRequest(id, result);
}

/** Resolves a pending `clarify` server request. */
export function resolveClarifyServerRequest(id: string, answer: string | readonly string[]): boolean {
  const entry = pendingDeferreds.get(id);
  if (!entry || entry.request.kind !== 'clarify') return false;
  const result: ClarifyResult = { answer };
  return respondToServerRequest(id, result);
}

/** Resolves a pending `sudo` or `secret` server request with a string value. */
export function resolveValueServerRequest(id: string, value: string): boolean {
  const entry = pendingDeferreds.get(id);
  if (!entry || (entry.request.kind !== 'sudo' && entry.request.kind !== 'secret')) return false;
  const result: ValueResult = { value };
  return respondToServerRequest(id, result);
}

/** Rejects/cancels an open server request with an explicit reason. */
export function rejectServerRequest(id: string, reason: string): boolean {
  const entry = pendingDeferreds.get(id);
  if (!entry) return false;
  pendingDeferreds.delete(id);
  syncStore();
  entry.reject(new ServerRequestCancelledError(id, reason));
  return true;
}

/** Cancels all pending server requests associated with a session. */
export function cancelServerRequestsForSession(sessionId: string, reason: string): number {
  let cancelled = 0;
  for (const [id, entry] of Array.from(pendingDeferreds.entries())) {
    if (entry.request.sessionId !== sessionId) continue;
    pendingDeferreds.delete(id);
    entry.reject(new ServerRequestCancelledError(id, reason));
    cancelled += 1;
  }
  if (cancelled > 0) syncStore();
  return cancelled;
}

/** Query: whether a server request id is currently awaiting user input. */
export function hasPendingServerRequest(id: string): boolean {
  return pendingDeferreds.has(id);
}

/** Query: returns pending server requests scoped to a session (or global requests). */
export function getPendingServerRequestsForSession(sessionId: string): readonly PendingServerRequest[] {
  return serverRequestsStore
    .get()
    .filter((req) => req.sessionId === null || req.sessionId === sessionId);
}

/** Clears all open server requests for unit tests. */
export function resetServerRequestsForTests(): void {
  pendingDeferreds.clear();
  serverRequestsStore.set([]);
}
