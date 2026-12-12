import crypto from 'node:crypto';
import { isOwnerRole } from '../../governance/domain/actors/OwnerAuthority.js';
import type {
  ConversationId,
  MessageId,
  OrgId,
  UserId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  DECISION_CONTRACT_VERSION,
  type DecisionRequest,
  type DecisionState,
} from '../../../contracts/decision/DecisionContract.js';
import {
  deriveLegacyApprovalRecord,
  type GatewayApprovalActionMeta,
} from '../../decisions/adapters/GatewayApprovalShadowMirror.js';
import {
  formatDecisionStateLabel,
  projectDecisionForChannel,
  type DecisionSurfaceProjectionResult,
} from '../../decisions/application/DecisionProjection.js';
import {
  DecisionAmbiguousOutcomeError,
  DecisionError,
  DecisionPreExecutionError,
} from '../../decisions/domain/DecisionErrors.js';
import { DecisionExecutor } from '../../decisions/application/DecisionExecutor.js';
import { DecisionPolicyEngine } from '../../decisions/application/DecisionPolicyEngine.js';
import {
  DecisionService,
  type CreateDecisionInput,
  type DecisionActorContext,
} from '../../decisions/application/DecisionService.js';
import { DecisionEventBus } from '../../decisions/infrastructure/DecisionEventBus.js';
import { InMemoryDecisionStore } from '../../decisions/infrastructure/InMemoryDecisionStore.js';
import { SqliteDecisionStore } from '../../decisions/infrastructure/SqliteDecisionStore.js';
import type { DecisionStorePort } from '../../decisions/infrastructure/DecisionStore.js';
import {
  adaptInquiryToDecisionInput,
  adaptPermissionToDecisionInput,
  adaptValueTransactionToDecisionInput,
  type UnifiedInquiryAdapterInput,
  type UnifiedPermissionAdapterInput,
  type UnifiedValueTransactionAdapterInput,
} from '../../decisions/adapters/DecisionSystemUnificationAdapters.js';
import {
  GatewayConversationError,
  type ConversationAuthContext,
  type GatewayConversationService,
} from './GatewayConversationService.js';
import type { GatewayConversationRealtimeService } from './GatewayConversationRealtimeService.js';

export type ConversationApprovalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'expired';

export type ApprovalExecutionStatus =
  | 'not_started'
  | 'executing'
  | 'succeeded'
  | 'failed'
  | 'unknown';

/**
 * Explicit error indicating an approved action failed before producing any
 * external side effect, making a subsequent retry safe.
 */
export class ApprovalPreExecutionError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ApprovalPreExecutionError';
  }
}

/**
 * Explicit error indicating an approved action failed after a side effect may
 * have already occurred, leaving execution outcome unknown until reconciled or
 * retried with a matching idempotency key.
 */
export class ApprovalAmbiguousOutcomeError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ApprovalAmbiguousOutcomeError';
  }
}

export interface ConversationApprovalRecord {
  readonly id: string;
  readonly orgId: OrgId;
  readonly conversationId: ConversationId;
  readonly messageId: MessageId;
  readonly action: string;
  readonly actionPayload?: Readonly<Record<string, unknown>>;
  readonly requestedBy: string;
  readonly requestedTo: UserId;
  readonly status: ConversationApprovalStatus;
  readonly humanWaiting: boolean;
  readonly executionStatus: ApprovalExecutionStatus;
  readonly executionError?: string | null;
  readonly stateLabel?: string;
  readonly expiresAt: number | null;
  readonly createdAt: number;
  readonly decidedAt: number | null;
  readonly decidedBy: UserId | null;
  readonly executedAt: number | null;
  readonly revision: number;
}

export interface ConversationApprovalPresentation {
  readonly approvalId: string;
  readonly card: DecisionSurfaceProjectionResult['card'];
  readonly projection: DecisionSurfaceProjectionResult['projected'];
}

export interface ConversationApprovalSurfaceList {
  readonly approvals: readonly ConversationApprovalRecord[];
  readonly presentations: readonly ConversationApprovalPresentation[];
}

export interface ApprovalAuditEntry {
  readonly id: string;
  readonly approvalId: string;
  readonly orgId: OrgId;
  readonly conversationId: ConversationId;
  readonly actorUserId: string;
  readonly event: 'approval.requested' | 'approval.approved' | 'approval.rejected' | 'approval.expired' | 'approval.executed';
  readonly createdAt: number;
}

export interface ApprovalStoreSnapshot {
  readonly approvals: readonly ConversationApprovalRecord[];
  readonly audit: readonly ApprovalAuditEntry[];
}

export interface ApprovalExecutionContext {
  readonly idempotencyKey: string;
  readonly authContext: ConversationAuthContext;
  readonly attempt: number;
}

export type ApprovalExecutorOutcome =
  | void
  | {
      readonly outcome?: 'succeeded' | 'failed' | 'unknown';
      readonly error?: string | null;
    };

export interface ApprovalActionExecutor {
  execute(
    record: ConversationApprovalRecord,
    context?: ApprovalExecutionContext,
  ): Promise<ApprovalExecutorOutcome>;
}

/** Input shared by the synchronous and asynchronous approval entry points. */
export interface ConversationApprovalRequestInput {
  readonly id?: string;
  readonly conversationId: ConversationId;
  readonly messageId: MessageId;
  readonly action: string;
  readonly actionPayload?: Readonly<Record<string, unknown>>;
  readonly requestedBy: string;
  readonly requestedTo: UserId;
  readonly expiresInMs?: number;
  readonly executeAuthorizedAction?: () => Promise<void>;
}

export function buildApprovalIdempotencyKey(record: Pick<ConversationApprovalRecord, 'orgId' | 'id'>): string {
  return `approval:${record.orgId}:${record.id}`;
}

/** Upper bound for in-memory approval bookkeeping; persistence remains authoritative. */
const MAX_TRACKED_APPROVALS = 10_000;

function isLegacyBinaryApprovalDecision(decision: DecisionRequest): boolean {
  if (decision.purpose !== 'approval' || decision.questions.length !== 1) return false;
  const question = decision.questions[0]!;
  if (question.id !== 'approval' || question.isMultiSelect || question.allowWriteIn) return false;
  const optionIds = new Set(question.options.map((option) => option.id));
  return question.options.length === 2
    && optionIds.size === 2
    && optionIds.has('approve')
    && optionIds.has('reject');
}

function assertLegacyBinaryApprovalDecision(decision: DecisionRequest): void {
  if (!isLegacyBinaryApprovalDecision(decision)) {
    throw new GatewayConversationError(
      'not_found',
      `Approval '${decision.id}' was not found.`,
    );
  }
}

export class GatewayConversationApprovalService {
  readonly #conversations: GatewayConversationService;
  readonly #realtime: GatewayConversationRealtimeService;
  readonly #now: () => number;
  readonly #pendingActions = new Map<string, () => Promise<void>>();
  readonly #actionMeta = new Map<string, GatewayApprovalActionMeta>();
  readonly #attemptCounter = new Map<string, number>();
  readonly #requestActors = new Map<string, ConversationAuthContext>();
  readonly #actionExecutor?: ApprovalActionExecutor;
  readonly #decisions: DecisionService;
  readonly #ownsDecisionStore: boolean;
  #decisionStoreClosed = false;

  constructor(
    conversations: GatewayConversationService,
    realtime: GatewayConversationRealtimeService,
    nowOrOptions:
      | (() => number)
      | {
          readonly now?: () => number;
          readonly actionExecutor?: ApprovalActionExecutor;
          readonly initialSnapshot?: ApprovalStoreSnapshot;
          readonly decisionService?: DecisionService;
          readonly store?: DecisionStorePort;
          readonly dbPath?: string;
        } = () => Date.now(),
    initialSnapshot?: ApprovalStoreSnapshot,
  ) {
    this.#conversations = conversations;
    this.#realtime = realtime;
    let customDecisions: DecisionService | undefined;
    let customStore: DecisionStorePort | undefined;
    let customDbPath: string | undefined;
    let snap: ApprovalStoreSnapshot | undefined = initialSnapshot;
    if (typeof nowOrOptions === 'function') {
      this.#now = nowOrOptions;
    } else {
      this.#now = nowOrOptions.now ?? (() => Date.now());
      this.#actionExecutor = nowOrOptions.actionExecutor;
      customDecisions = nowOrOptions.decisionService;
      customStore = nowOrOptions.store;
      customDbPath = nowOrOptions.dbPath;
      snap = nowOrOptions.initialSnapshot ?? initialSnapshot;
    }
    if (customDecisions) {
      this.#decisions = customDecisions;
      this.#ownsDecisionStore = false;
    } else {
      // Only a store created from dbPath belongs to this service. An injected
      // store (or DecisionService) stays owned by its caller, whose lifecycle
      // shutdown must close it; closing it here would break shared hosts.
      this.#ownsDecisionStore = !customStore && Boolean(customDbPath);
      const store: DecisionStorePort =
        customStore ??
        (customDbPath ? new SqliteDecisionStore(customDbPath) : new InMemoryDecisionStore());
      const eventBus = new DecisionEventBus(store, this.#now);
      const policyEngine = new DecisionPolicyEngine();
      const executor = new DecisionExecutor(store, eventBus, this.#now);
      this.#decisions = new DecisionService({
        store,
        eventBus,
        policyEngine,
        executor,
        now: this.#now,
      });
    }

    this.#decisions.executor.register('gateway:approval', async (executingDecision, execCtx) => {
      const meta = this.#actionMeta.get(executingDecision.id);
      const pendingFn = this.#pendingActions.get(executingDecision.id);
      if (pendingFn) {
        await pendingFn();
        return;
      }
      if (this.#actionExecutor && meta) {
        const actorContext = this.#requestActors.get(executingDecision.id);
        if (!actorContext) {
          throw new DecisionPreExecutionError(
            'No authenticated actor context is available for this approval execution.',
          );
        }
        const approvalForExecutor = deriveLegacyApprovalRecord(executingDecision, meta);
        const outcome = await this.#actionExecutor.execute(approvalForExecutor, {
          idempotencyKey: execCtx.idempotencyKey,
          authContext: actorContext,
          attempt: 1,
        });
        if (outcome && typeof outcome === 'object' && outcome.outcome && outcome.outcome !== 'succeeded') {
          const msg = outcome.error?.trim() || 'Approval execution failed.';
          if (outcome.outcome === 'unknown') {
            throw new DecisionAmbiguousOutcomeError(msg);
          }
          throw new DecisionPreExecutionError(msg);
        }
        return;
      }
      throw new DecisionPreExecutionError(
        'No executable action handler is available for this approval.',
      );
    });

    this.#decisions.eventBus.subscribe((event) => {
      const stateFromType =
        event.type === 'decision.requested'
          ? 'pending'
          : event.type === 'decision.answered'
            ? 'answered'
            : event.type === 'decision.executing'
              ? 'executing'
              : event.type === 'decision.completed'
                ? 'completed'
                : event.type === 'decision.failed'
                  ? 'failed'
                  : event.type === 'decision.uncertain'
                    ? 'uncertain'
                    : event.type === 'decision.expired'
                      ? 'expired'
                      : event.type === 'decision.cancelled'
                        ? 'cancelled'
                        : (typeof event.payload.state === 'string'
                            ? (event.payload.state as DecisionState)
                            : 'pending');
      this.#realtime.publishEvent({
        orgId: event.orgId,
        ...(event.conversationId ? { conversationId: event.conversationId } : {}),
        type: event.type,
        payload: {
          decisionId: event.decisionId,
          revision: event.revision,
          stateLabel: formatDecisionStateLabel(stateFromType),
          ...event.payload,
          conversationApproval: this.#actionMeta.has(event.decisionId),
        },
      });
    });

    if (snap) {
      this.#restoreSnapshot(snap);
    } else {
      const persisted = this.#conversations.store.exportApprovalsSnapshot();
      for (const approval of persisted.approvals) {
        this.#hydrateApprovalRecord(approval);
      }
    }
  }

  get decisions(): DecisionService {
    return this.#decisions;
  }

  /**
   * Releases the decision store this service created from `dbPath`.
   *
   * Idempotent. Stores injected by the caller (custom store or custom
   * DecisionService) are deliberately not closed here: their owner controls
   * the lifecycle and may share them with other services.
   */
  public shutdown(): void {
    if (!this.#ownsDecisionStore || this.#decisionStoreClosed) {
      return;
    }
    this.#decisionStoreClosed = true;
    this.#decisions.store.close();
  }

  #assertApprovalIdAvailable(approvalId: string): void {
    if (this.#decisions.store.findOrgByDecisionId(approvalId) !== null) {
      throw new GatewayConversationError(
        'conflict',
        `Decision '${approvalId}' already exists.`,
      );
    }
  }

  /**
   * Drops the in-memory execution draft only when no decision was persisted.
   * A decision that already reached the store keeps its metadata: retries and
   * reconciliation still need the original action payload.
   */
  #discardUnpersistedApprovalDraft(orgId: OrgId, approvalId: string): void {
    if (this.#decisions.store.getRequest(orgId, approvalId)) {
      return;
    }
    this.#actionMeta.delete(approvalId);
    this.#forgetApprovalRuntimeState(approvalId);
  }

  #rememberActionMeta(approvalId: string, meta: GatewayApprovalActionMeta): void {
    this.#actionMeta.set(approvalId, meta);
    while (this.#actionMeta.size > MAX_TRACKED_APPROVALS) {
      const oldest = this.#actionMeta.keys().next().value;
      if (oldest === undefined || oldest === approvalId) break;
      this.#actionMeta.delete(oldest);
    }
  }

  #rememberRequestActor(approvalId: string, ctx: ConversationAuthContext): void {
    this.#requestActors.set(approvalId, ctx);
    while (this.#requestActors.size > MAX_TRACKED_APPROVALS) {
      const oldest = this.#requestActors.keys().next().value;
      if (oldest === undefined || oldest === approvalId) break;
      this.#requestActors.delete(oldest);
    }
  }

  #forgetApprovalRuntimeState(approvalId: string): void {
    this.#pendingActions.delete(approvalId);
    this.#attemptCounter.delete(approvalId);
    this.#requestActors.delete(approvalId);
  }

  #toDecisionCtx(ctx: ConversationAuthContext): DecisionActorContext {
    return {
      orgId: ctx.orgId,
      userId: ctx.userId,
      orgRole: ctx.orgRole,
      roles: ctx.roles,
    };
  }

  #mapDecisionError(error: unknown): never {
    if (error instanceof DecisionError) {
      const mappedCode =
        error.code === 'not_found'
          ? 'not_found'
          : error.code === 'forbidden'
            ? 'forbidden'
            : error.code === 'pending'
              ? 'pending'
              : error.code === 'validation'
                ? 'invalid_params'
                : 'conflict';
      throw new GatewayConversationError(mappedCode, error.message);
    }
    throw error;
  }

  #assertActorAuthorized(
    ctx: DecisionActorContext,
    decision: DecisionRequest,
  ): void {
    try {
      this.#decisions.assertActorAuthorized(ctx, decision);
    } catch (error: unknown) {
      this.#mapDecisionError(error);
    }
  }

  #hydrateApprovalRecord(approval: ConversationApprovalRecord): void {
    const meta: GatewayApprovalActionMeta = {
      messageId: approval.messageId,
      action: approval.action,
      actionPayload: approval.actionPayload ?? {},
      requestedTo: approval.requestedTo,
    };
    this.#rememberActionMeta(approval.id, meta);
    if (this.#decisions.store.getRequest(approval.orgId, approval.id)) {
      return;
    }
    const state: DecisionState =
      approval.status === 'pending'
        ? 'pending'
        : approval.status === 'rejected'
          ? 'denied'
          : approval.status === 'expired'
            ? 'expired'
            : approval.executionStatus === 'succeeded'
              ? 'completed'
              : approval.executionStatus === 'failed'
                ? 'failed'
                : approval.executionStatus === 'unknown'
                  ? 'uncertain'
                  : approval.executionStatus === 'executing'
                    ? 'executing'
                    : 'answered';

    const hydrated: DecisionRequest = {
      version: DECISION_CONTRACT_VERSION,
      id: approval.id,
      orgId: approval.orgId,
      conversationId: approval.conversationId,
      correlationId: `approval:${approval.id}`,
      purpose: 'approval',
      optionSource: 'constrained',
      title: approval.action,
      questions: [
        {
          id: 'approval',
          question: approval.action,
          isMultiSelect: false,
          options: [
            { id: 'approve', label: 'Approve', style: 'success', scope: 'once' },
            { id: 'reject', label: 'Reject', style: 'danger' },
          ],
          allowWriteIn: false,
        },
      ],
      defaultOptionId: 'reject',
      allowDefer: false,
      requestedBy: approval.requestedBy,
      approvers: { people: [approval.requestedTo] },
      scope: 'once',
      riskLevel: 'high',
      ownerOnly: false,
      expiresAt: approval.expiresAt,
      revision: approval.revision,
      priority: 10,
      execution: {
        required: true,
        idempotencyKey: buildApprovalIdempotencyKey(approval),
        executorRef: 'gateway:approval',
      },
      state,
      answers:
        approval.decidedBy && approval.decidedAt !== null
          ? [
              {
                questionId: 'approval',
                selectedOptionIds: [approval.status === 'rejected' ? 'reject' : 'approve'],
                answeredBy: approval.decidedBy,
                answeredAt: approval.decidedAt,
                revision: approval.revision,
              },
            ]
          : [],
      receipts: [],
      createdAt: approval.createdAt,
      updatedAt: approval.executedAt ?? approval.decidedAt ?? approval.createdAt,
    };
    this.#decisions.restoreRequest(hydrated);
  }

  #restoreSnapshot(snapshot: ApprovalStoreSnapshot): void {
    for (const approval of snapshot.approvals) {
      this.#conversations.store.saveApproval(approval);
      this.#hydrateApprovalRecord(approval);
    }
    for (const entry of snapshot.audit) {
      this.#conversations.store.appendApprovalAudit(entry);
    }
  }

  exportSnapshot(): ApprovalStoreSnapshot {
    return this.#conversations.store.exportApprovalsSnapshot();
  }

  requestApproval(
    ctx: ConversationAuthContext,
    input: ConversationApprovalRequestInput,
  ): ConversationApprovalRecord {
    const prepared = this.#prepareApprovalRequest(ctx, input);
    let decision: DecisionRequest;
    try {
      decision = this.#decisions.createAndPublish(
        this.#toDecisionCtx(ctx),
        prepared.decisionInput,
      );
    } catch (error: unknown) {
      this.#discardUnpersistedApprovalDraft(ctx.orgId, prepared.id);
      this.#mapDecisionError(error);
    }
    return this.#finalizeRequestedApproval(prepared, decision);
  }

  /**
   * Async variant supporting policy rules that resolve via `auto_allow` with
   * real `DecisionExecutor` execution before returning.
   */
  async requestApprovalAsync(
    ctx: ConversationAuthContext,
    input: ConversationApprovalRequestInput,
  ): Promise<ConversationApprovalRecord> {
    const prepared = this.#prepareApprovalRequest(ctx, input);
    let decision: DecisionRequest;
    try {
      decision = await this.#decisions.createAndPublishAsync(
        this.#toDecisionCtx(ctx),
        prepared.decisionInput,
      );
    } catch (error: unknown) {
      this.#discardUnpersistedApprovalDraft(ctx.orgId, prepared.id);
      this.#mapDecisionError(error);
    }
    return this.#finalizeRequestedApproval(prepared, decision);
  }

  #prepareApprovalRequest(
    ctx: ConversationAuthContext,
    input: ConversationApprovalRequestInput,
  ): {
    readonly id: string;
    readonly requestedBy: string;
    readonly now: number;
    readonly meta: GatewayApprovalActionMeta;
    readonly decisionInput: CreateDecisionInput;
  } {
    this.#conversations.getConversation(ctx, input.conversationId);
    const action = typeof input.action === 'string' ? input.action.trim() : '';
    if (!action) {
      throw new GatewayConversationError('invalid_params', 'Approval action is required.');
    }
    const requestedBy = typeof input.requestedBy === 'string' ? input.requestedBy.trim() : '';
    if (!requestedBy) {
      throw new GatewayConversationError('invalid_params', 'Approval requester is required.');
    }
    if (
      input.expiresInMs !== undefined
      && (!Number.isFinite(input.expiresInMs) || input.expiresInMs <= 0)
    ) {
      throw new GatewayConversationError(
        'invalid_params',
        'expiresInMs must be a positive number of milliseconds.',
      );
    }
    const now = this.#now();
    const id = input.id?.trim() || `apr-${crypto.randomUUID()}`;
    this.#assertApprovalIdAvailable(id);
    const meta: GatewayApprovalActionMeta = {
      messageId: input.messageId,
      action,
      actionPayload: input.actionPayload ?? {},
      requestedTo: input.requestedTo,
    };
    this.#rememberActionMeta(id, meta);
    this.#rememberRequestActor(id, ctx);
    if (input.executeAuthorizedAction) {
      this.#pendingActions.set(id, input.executeAuthorizedAction);
    }
    const decisionInput: CreateDecisionInput = {
      id,
      conversationId: input.conversationId,
      correlationId: `approval:${id}`,
      purpose: 'approval',
      optionSource: 'constrained',
      title: meta.action,
      questions: [
        {
          id: 'approval',
          question: meta.action,
          isMultiSelect: false,
          options: [
            { id: 'approve', label: 'Approve', style: 'success', scope: 'once' },
            { id: 'reject', label: 'Reject', style: 'danger' },
          ],
          allowWriteIn: false,
        },
      ],
      defaultOptionId: 'reject',
      requestedBy,
      approvers: { people: [input.requestedTo] },
      scope: 'once',
      riskLevel: 'high',
      ownerOnly: false,
      expiresAt: input.expiresInMs ? now + input.expiresInMs : null,
      revision: 1,
      priority: 10,
      execution: {
        required: true,
        idempotencyKey: buildApprovalIdempotencyKey({ orgId: ctx.orgId, id }),
        executorRef: 'gateway:approval',
      },
    };
    return { id, requestedBy, now, meta, decisionInput };
  }

  #finalizeRequestedApproval(
    prepared: {
      readonly requestedBy: string;
      readonly now: number;
      readonly meta: GatewayApprovalActionMeta;
    },
    decision: DecisionRequest,
  ): ConversationApprovalRecord {
    const record = deriveLegacyApprovalRecord(decision, prepared.meta);
    this.#conversations.store.saveApproval(record);
    this.#recordAudit(record, prepared.requestedBy, 'approval.requested', prepared.now);
    this.#realtime.publishEvent({
      orgId: record.orgId,
      conversationId: record.conversationId,
      type: 'approval.requested',
      payload: {
        approvalId: record.id,
        messageId: record.messageId,
        action: record.action,
        requestedBy: record.requestedBy,
        requestedTo: record.requestedTo,
        humanWaiting: record.humanWaiting,
        stateLabel: record.stateLabel,
      },
    });
    return record;
  }

  async decideApproval(
    ctx: ConversationAuthContext,
    input: {
      readonly approvalId: string;
      readonly decision: 'approve' | 'reject';
      readonly idempotencyKey?: string;
      readonly retryUnknown?: boolean;
      readonly executeAuthorizedAction?: (context?: ApprovalExecutionContext) => Promise<ApprovalExecutorOutcome>;
    },
  ): Promise<ConversationApprovalRecord> {
    if (typeof input.approvalId !== 'string' || !input.approvalId.trim()) {
      throw new GatewayConversationError('invalid_params', 'approvalId is required.');
    }
    if (input.decision !== 'approve' && input.decision !== 'reject') {
      throw new GatewayConversationError(
        'invalid_params',
        "decision must be either 'approve' or 'reject'.",
      );
    }
    const decisionCtx = this.#toDecisionCtx(ctx);
    const trimmedId = input.approvalId.trim();
    let current: DecisionRequest;
    try {
      current = this.#decisions.getRequest(decisionCtx, trimmedId);
    } catch (error: unknown) {
      this.#mapDecisionError(error);
    }
    assertLegacyBinaryApprovalDecision(current);
    this.#conversations.getConversation(ctx, current.conversationId!);
    // Authorize before the idempotent early returns below: an actor who could
    // never decide this card must not receive its state.
    this.#assertActorAuthorized(decisionCtx, current);
    const meta = this.#actionMeta.get(current.id) ?? {
      messageId: 'root' as MessageId,
      action: current.title,
      actionPayload: {},
      requestedTo: current.approvers?.people?.[0] ?? ctx.userId,
    };

    if (current.state === 'completed' && input.decision === 'approve') {
      return deriveLegacyApprovalRecord(current, meta);
    }
    if (current.state === 'denied' && input.decision === 'reject') {
      return deriveLegacyApprovalRecord(current, meta);
    }

    const expectedKey = buildApprovalIdempotencyKey({ orgId: current.orgId, id: current.id });
    if (input.idempotencyKey && input.idempotencyKey.trim() !== expectedKey) {
      throw new GatewayConversationError(
        'conflict',
        'Approval retry idempotencyKey does not match the canonical approval execution key.',
      );
    }

    const executeHandler = async (
      executingDecision: DecisionRequest,
      execContext: { readonly idempotencyKey: string },
    ): Promise<void> => {
      const attempt = (this.#attemptCounter.get(executingDecision.id) ?? 0) + 1;
      this.#attemptCounter.set(executingDecision.id, attempt);
      while (this.#attemptCounter.size > MAX_TRACKED_APPROVALS) {
        const oldest = this.#attemptCounter.keys().next().value;
        if (oldest === undefined || oldest === executingDecision.id) break;
        this.#attemptCounter.delete(oldest);
      }
      const approvalForExecutor = deriveLegacyApprovalRecord(executingDecision, meta);
      const approvalCtx: ApprovalExecutionContext = {
        idempotencyKey: execContext.idempotencyKey,
        authContext: ctx,
        attempt,
      };
      const pendingFn = this.#pendingActions.get(executingDecision.id);
      const actionFn: (() => Promise<ApprovalExecutorOutcome>) | null = input.executeAuthorizedAction
        ? () => input.executeAuthorizedAction!(approvalCtx)
        : pendingFn
          ? () => pendingFn()
          : this.#actionExecutor
            ? () => this.#actionExecutor!.execute(approvalForExecutor, approvalCtx)
            : null;

      if (!actionFn) {
        throw new DecisionPreExecutionError(
          'No executable action handler is available for this approval.',
        );
      }

      try {
        const outcome = await actionFn();
        if (outcome && typeof outcome === 'object' && outcome.outcome && outcome.outcome !== 'succeeded') {
          const errorMessage =
            outcome.error?.trim() ||
            (outcome.outcome === 'unknown'
              ? 'Approval execution ended with an unknown outcome after possible side effect.'
              : 'Approval execution failed.');
          if (outcome.outcome === 'unknown') {
            throw new DecisionAmbiguousOutcomeError(errorMessage);
          }
          throw new DecisionPreExecutionError(errorMessage);
        }
      } catch (error: unknown) {
        if (error instanceof ApprovalPreExecutionError) {
          throw new DecisionPreExecutionError(error.message, { cause: error });
        }
        if (error instanceof ApprovalAmbiguousOutcomeError) {
          throw new DecisionAmbiguousOutcomeError(error.message, { cause: error });
        }
        throw error;
      }
    };

    try {
      let updated: DecisionRequest;
      if (current.state === 'uncertain' && input.decision === 'approve') {
        const hasExplicitIdempotencyRetry =
          input.retryUnknown === true || input.idempotencyKey?.trim() === expectedKey;
        if (!hasExplicitIdempotencyRetry) {
          throw new GatewayConversationError(
            'pending',
            'Approval execution outcome is unknown after a possible side effect; supply the canonical idempotencyKey or reconcileExecution.',
          );
        }
        this.#decisions.reconcile(decisionCtx, {
          decisionId: current.id,
          outcome: 'failed',
          evidence: 'Explicit idempotencyKey retry requested on uncertain approval.',
        });
        updated = await this.#decisions.retryFailedExecution(decisionCtx, {
          decisionId: current.id,
          executeHandler,
        });
      } else if (current.state === 'failed' && input.decision === 'approve') {
        updated = await this.#decisions.retryFailedExecution(decisionCtx, {
          decisionId: current.id,
          executeHandler,
        });
      } else {
        updated = await this.#decisions.answer(decisionCtx, {
          decisionId: current.id,
          revision: current.revision,
          answers:
            input.decision === 'reject'
              ? []
              : [{ questionId: 'approval', selectedOptionIds: ['approve'] }],
          deny: input.decision === 'reject',
          executeHandler,
        });
      }

      this.#forgetApprovalRuntimeState(updated.id);
      const derived = deriveLegacyApprovalRecord(updated, meta);
      this.#conversations.store.saveApproval(derived);
      if (derived.status === 'rejected') {
        this.#recordAudit(derived, ctx.userId, 'approval.rejected', updated.updatedAt);
      } else {
        this.#recordAudit(derived, ctx.userId, 'approval.approved', derived.decidedAt ?? updated.updatedAt);
        if (derived.executionStatus === 'succeeded') {
          this.#recordAudit(derived, ctx.userId, 'approval.executed', derived.executedAt ?? updated.updatedAt);
        }
      }
      this.#publishApprovalOutcomeEvent(derived);
      return derived;
    } catch (error: unknown) {
      try {
        const latest = this.#decisions.getRequest(decisionCtx, current.id);
        const derived = deriveLegacyApprovalRecord(latest, meta);
        this.#conversations.store.saveApproval(derived);
        if (derived.status === 'expired') {
          this.#forgetApprovalRuntimeState(derived.id);
          this.#recordAudit(derived, ctx.userId, 'approval.expired', latest.updatedAt);
          throw new GatewayConversationError('conflict', 'Approval request has expired.');
        }
        if (derived.status === 'approved') {
          const existingAudit = this.#conversations.store.listApprovalAudit(derived.id);
          if (!existingAudit.some((a) => a.event === 'approval.approved')) {
            this.#recordAudit(
              derived,
              ctx.userId,
              'approval.approved',
              derived.decidedAt ?? latest.updatedAt,
            );
          }
        }
        this.#publishApprovalOutcomeEvent(derived);
      } catch (syncError: unknown) {
        if (syncError instanceof GatewayConversationError) {
          throw syncError;
        }
        const detail = syncError instanceof Error ? syncError.message : String(syncError);
        throw new GatewayConversationError(
          'conflict',
          `Approval outcome could not be synchronized after an execution error: ${detail}`,
        );
      }

      if (error instanceof DecisionPreExecutionError && error.cause instanceof ApprovalPreExecutionError) {
        throw error.cause;
      }
      if (error instanceof DecisionPreExecutionError && error.message.includes('No executable action handler')) {
        throw new GatewayConversationError('invalid_params', error.message);
      }
      if (error instanceof DecisionAmbiguousOutcomeError && error.cause instanceof ApprovalAmbiguousOutcomeError) {
        throw error.cause;
      }
      if (error instanceof DecisionError) {
        this.#mapDecisionError(error);
      }
      throw error;
    }
  }

  reconcileExecution(
    ctx: ConversationAuthContext,
    input: {
      readonly approvalId: string;
      readonly outcome: 'succeeded' | 'failed';
      readonly error?: string | null;
    },
  ): ConversationApprovalRecord {
    if (typeof input.approvalId !== 'string' || !input.approvalId.trim()) {
      throw new GatewayConversationError('invalid_params', 'approvalId is required.');
    }
    if (input.outcome !== 'succeeded' && input.outcome !== 'failed') {
      throw new GatewayConversationError(
        'invalid_params',
        "Reconciliation outcome must be 'succeeded' or 'failed'.",
      );
    }
    const decisionCtx = this.#toDecisionCtx(ctx);
    const trimmedId = input.approvalId.trim();
    let current: DecisionRequest;
    try {
      current = this.#decisions.getRequest(decisionCtx, trimmedId);
    } catch (error: unknown) {
      this.#mapDecisionError(error);
    }
    assertLegacyBinaryApprovalDecision(current);
    this.#conversations.getConversation(ctx, current.conversationId!);
    // Authorize before the state pre-checks below so conflicts never reveal
    // approval state to actors outside the approver policy.
    this.#assertActorAuthorized(decisionCtx, current);
    const meta = this.#actionMeta.get(current.id);

    if (current.state === 'failed' && input.outcome === 'succeeded') {
      throw new GatewayConversationError(
        'conflict',
        'Approval execution failed prior to side effects; retry execution via decideApproval instead.',
      );
    }
    if (current.state === 'pending' || current.state === 'answered') {
      throw new GatewayConversationError(
        'conflict',
        'Cannot reconcile execution before execution has started.',
      );
    }
    if (current.state === 'denied' || current.state === 'expired' || current.state === 'cancelled') {
      throw new GatewayConversationError(
        'conflict',
        `Cannot reconcile execution for approval in status ${deriveLegacyApprovalRecord(current, meta).status}.`,
      );
    }
    if (current.state === 'completed' && input.outcome === 'failed') {
      throw new GatewayConversationError(
        'conflict',
        'Approval execution has already succeeded and cannot be reconciled as failed.',
      );
    }

    let reconciled: DecisionRequest;
    try {
      reconciled = this.#decisions.reconcile(decisionCtx, {
        decisionId: current.id,
        outcome: input.outcome === 'succeeded' ? 'completed' : 'failed',
        evidence: input.error?.trim() || `Execution reconciled as ${input.outcome}.`,
      });
    } catch (error: unknown) {
      this.#mapDecisionError(error);
    }

    const derived = deriveLegacyApprovalRecord(reconciled, meta);
    this.#conversations.store.saveApproval(derived);
    if (derived.executionStatus === 'succeeded') {
      this.#forgetApprovalRuntimeState(derived.id);
      this.#recordAudit(derived, ctx.userId, 'approval.executed', derived.executedAt ?? reconciled.updatedAt);
    }
    this.#publishApprovalOutcomeEvent(derived);
    return derived;
  }

  #listDecisionRequests(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
  ): readonly DecisionRequest[] {
    this.#conversations.getConversation(ctx, conversationId);
    return this.#decisions
      .listRequests(this.#toDecisionCtx(ctx), { conversationId })
      .filter(isLegacyBinaryApprovalDecision);
  }

  listApprovals(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
  ): readonly ConversationApprovalRecord[] {
    return this.#listDecisionRequests(ctx, conversationId).map((decision) =>
      this.#recordForReader(ctx, decision),
    );
  }

  listApprovalsForSurface(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    surface: string,
  ): ConversationApprovalSurfaceList {
    const decisions = this.#listDecisionRequests(ctx, conversationId);
    return {
      approvals: decisions.map((decision) => this.#recordForReader(ctx, decision)),
      presentations: decisions.map((decision) => {
        const projected = projectDecisionForChannel(decision, surface);
        return {
          approvalId: decision.id,
          card: projected.card,
          projection: projected.projected,
        };
      }),
    };
  }

  /**
   * Projects a record for a conversation reader. The action payload can carry
   * execution secrets, so it is only visible to actors who may decide the card
   * (approvers and organization owners/admins) or to its requester.
   */
  #recordForReader(
    ctx: ConversationAuthContext,
    decision: DecisionRequest,
  ): ConversationApprovalRecord {
    const record = deriveLegacyApprovalRecord(decision, this.#actionMeta.get(decision.id));
    if (this.#canViewActionPayload(ctx, decision)) return record;
    const { actionPayload: _redacted, ...rest } = record;
    return rest;
  }

  #canViewActionPayload(ctx: ConversationAuthContext, decision: DecisionRequest): boolean {
    if (isOwnerRole(ctx.orgRole, 'actor') || ctx.orgRole === 'admin') return true;
    if (ctx.userId === decision.requestedBy) return true;
    return decision.approvers?.people?.includes(ctx.userId) ?? false;
  }

  listAudit(ctx: ConversationAuthContext, approvalId: string): readonly ApprovalAuditEntry[] {
    this.#requireReadableApproval(ctx, approvalId);
    return this.#conversations.store.listApprovalAudit(approvalId.trim());
  }

  #requireReadableApproval(
    ctx: ConversationAuthContext,
    approvalId: string,
  ): ConversationApprovalRecord {
    const trimmedId = approvalId.trim();
    let decision: DecisionRequest;
    try {
      decision = this.#decisions.getRequest(this.#toDecisionCtx(ctx), trimmedId);
    } catch (error: unknown) {
      this.#mapDecisionError(error);
    }
    assertLegacyBinaryApprovalDecision(decision);
    this.#conversations.getConversation(ctx, decision.conversationId!);
    return deriveLegacyApprovalRecord(decision, this.#actionMeta.get(decision.id));
  }

  public async createUnifiedDecision(
    ctx: ConversationAuthContext,
    payload:
      | { readonly kind: 'inquiry'; readonly input: UnifiedInquiryAdapterInput }
      | { readonly kind: 'permission'; readonly input: UnifiedPermissionAdapterInput }
      | { readonly kind: 'value_transaction'; readonly input: UnifiedValueTransactionAdapterInput },
  ): Promise<DecisionRequest> {
    const decisionInput =
      payload.kind === 'inquiry'
        ? adaptInquiryToDecisionInput(payload.input)
        : payload.kind === 'permission'
          ? adaptPermissionToDecisionInput(payload.input)
          : adaptValueTransactionToDecisionInput(payload.input);
    return this.#decisions.createAndPublish(
      this.#toDecisionCtx(ctx),
      decisionInput,
    );
  }

  #recordAudit(
    approval: ConversationApprovalRecord,
    actorUserId: string,
    event: ApprovalAuditEntry['event'],
    createdAt: number,
  ): void {
    this.#conversations.store.appendApprovalAudit({
      id: `aaudit-${crypto.randomUUID()}`,
      approvalId: approval.id,
      orgId: approval.orgId,
      conversationId: approval.conversationId,
      actorUserId,
      event,
      createdAt,
    });
  }

  #publishApprovalOutcomeEvent(record: ConversationApprovalRecord): void {
    this.#realtime.publishEvent({
      orgId: record.orgId,
      conversationId: record.conversationId,
      type: 'approval.decided',
      payload: {
        approvalId: record.id,
        status: record.status,
        executionStatus: record.executionStatus,
        executionError: record.executionError ?? null,
        stateLabel: record.stateLabel,
        decidedBy: record.decidedBy,
        executedAt: record.executedAt,
        humanWaiting: false,
      },
    });
  }
}
