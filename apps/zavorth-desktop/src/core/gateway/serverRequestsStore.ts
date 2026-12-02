import { atom, computed } from 'nanostores';
import type {
  ApprovalScope,
  ServerRequestMap,
} from '@zavorth/gateway-client-core';
import type {
  DecisionAnswerSubmission,
  DecisionOptionItem,
  DecisionQuestionItem,
} from '../approval/ConversationApprovalContract.js';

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
      readonly questions?: readonly DecisionQuestionItem[];
      readonly allowDefer?: boolean;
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
      readonly questions?: readonly DecisionQuestionItem[];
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

function parseDecisionQuestions(raw: unknown): readonly DecisionQuestionItem[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const parsed: DecisionQuestionItem[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const q = asRecord(raw[i]);
    const question = typeof q.question === 'string' ? q.question.trim() : '';
    if (!question) continue;
    const id = typeof q.id === 'string' && q.id.trim() ? q.id.trim() : `q-${i + 1}`;
    const rawOpts = Array.isArray(q.options) ? q.options : [];
    const options: DecisionOptionItem[] = rawOpts
      .map((item, optIdx): DecisionOptionItem | null => {
        if (typeof item === 'string') {
          return { id: item, label: item };
        }
        const optRec = asRecord(item);
        const label = typeof optRec.label === 'string' ? optRec.label : '';
        if (!label) return null;
        return {
          id: typeof optRec.id === 'string' && optRec.id.trim() ? optRec.id.trim() : `opt-${optIdx + 1}`,
          label,
          ...(typeof optRec.description === 'string' ? { description: optRec.description } : {}),
          ...(optRec.isRecommended === true ? { isRecommended: true } : {}),
          ...(optRec.style === 'primary' ||
          optRec.style === 'secondary' ||
          optRec.style === 'success' ||
          optRec.style === 'danger'
            ? { style: optRec.style }
            : {}),
        };
      })
      .filter((entry): entry is DecisionOptionItem => entry !== null);
    parsed.push({
      id,
      question,
      isMultiSelect: Boolean(q.isMultiSelect ?? q.multiSelect),
      options,
      allowWriteIn: q.allowWriteIn !== false,
      ...(typeof q.writeInPlaceholder === 'string' ? { writeInPlaceholder: q.writeInPlaceholder } : {}),
    });
  }
  return parsed.length > 0 ? parsed : undefined;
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

  const questions = parseDecisionQuestions(nested.questions ?? params.questions);
  const allowDefer = Boolean(nested.allowDefer ?? params.allowDefer);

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
    ...(questions ? { questions } : {}),
    ...(allowDefer ? { allowDefer } : {}),
    rawParams: params as unknown as ApprovalServerRequestParams | ApprovalRequestParams,
  };
}

function buildClarifyRequest(id: string, params: Record<string, unknown>): PendingServerRequest {
  const sessionId = typeof params.sessionId === 'string' && params.sessionId.trim() ? params.sessionId : null;
  const options = Array.isArray(params.options)
    ? params.options.filter((item): item is string => typeof item === 'string')
    : [];
  const questions = parseDecisionQuestions(params.questions);
  const questionText =
    typeof params.question === 'string' && params.question.trim()
      ? params.question
      : questions?.[0]?.question ?? '';
  return {
    id,
    kind: 'clarify',
    sessionId,
    createdAt: Date.now(),
    question: questionText,
    options,
    multiSelect: Boolean(params.multiSelect),
    ...(questions ? { questions } : {}),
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
    readonly answers?: readonly DecisionAnswerSubmission[];
    readonly applyToAll?: boolean;
  },
): boolean {
  const entry = pendingDeferreds.get(id);
  if (!entry || entry.request.kind !== 'approval') return false;
  const scope = resolution.scope ?? entry.request.defaultScope;
  const result: ApprovalResult & { readonly answers?: readonly DecisionAnswerSubmission[] } = {
    decision: resolution.choice,
    choice: resolution.choice,
    scope,
    ...(resolution.customResponse !== undefined ? { customResponse: resolution.customResponse } : {}),
    ...(resolution.answers !== undefined ? { answers: resolution.answers } : {}),
    ...(resolution.applyToAll !== undefined ? { all: resolution.applyToAll } : {}),
  };
  return respondToServerRequest(id, result);
}

function isDecisionAnswerArray(
  value: string | readonly string[] | readonly DecisionAnswerSubmission[],
): value is readonly DecisionAnswerSubmission[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    typeof value[0] === 'object' &&
    value[0] !== null &&
    'questionId' in value[0]
  );
}

/** Resolves a pending `clarify` server request (supports legacy string/string[] and multi-question answers). */
export function resolveClarifyServerRequest(
  id: string,
  answerOrAnswers: string | readonly string[] | readonly DecisionAnswerSubmission[],
): boolean {
  const entry = pendingDeferreds.get(id);
  if (!entry || entry.request.kind !== 'clarify') return false;
  if (isDecisionAnswerArray(answerOrAnswers)) {
    const summary = answerOrAnswers
      .map((item) => {
        const parts = [...item.selectedOptionIds, ...(item.writeInText ? [item.writeInText] : [])];
        return parts.join(', ');
      })
      .filter(Boolean)
      .join(' | ');
    const result: ClarifyResult & { readonly answers: readonly DecisionAnswerSubmission[] } = {
      answer: summary || 'answered',
      answers: answerOrAnswers,
    };
    return respondToServerRequest(id, result);
  }
  const result: ClarifyResult = { answer: answerOrAnswers };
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
