import crypto from 'node:crypto';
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
  type DecisionActorContext,
} from '../../decisions/application/DecisionService.js';
import { DecisionEventBus } from '../../decisions/infrastructure/DecisionEventBus.js';
import { InMemoryDecisionStore } from '../../decisions/infrastructure/InMemoryDecisionStore.js';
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

export function buildApprovalIdempotencyKey(record: Pick<ConversationApprovalRecord, 'orgId' | 'id'>): string {
  return `approval:${record.orgId}:${record.id}`;
}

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
  readonly #actionExecutor?: ApprovalActionExecutor;
  readonly #decisions: DecisionService;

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
        } = () => Date.now(),
    initialSnapshot?: ApprovalStoreSnapshot,
  ) {
    this.#conversations = conversations;
    this.#realtime = realtime;
    let customDecisions: DecisionService | undefined;
    let snap: ApprovalStoreSnapshot | undefined = initialSnapshot;
    if (typeof nowOrOptions === 'function') {
      this.#now = nowOrOptions;
    } else {
      this.#now = nowOrOptions.now ?? (() => Date.now());
      this.#actionExecutor = nowOrOptions.actionExecutor;
      customDecisions = nowOrOptions.decisionService;
      snap = nowOrOptions.initialSnapshot ?? initialSnapshot;
    }
    if (customDecisions) {
      this.#decisions = customDecisions;
    } else {
      const store = new InMemoryDecisionStore();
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
        const approvalForExecutor = deriveLegacyApprovalRecord(executingDecision, meta);
        const outcome = await this.#actionExecutor.execute(approvalForExecutor, {
          idempotencyKey: execCtx.idempotencyKey,
          authContext: {
            orgId: executingDecision.orgId,
            userId: (executingDecision.approvers?.people?.[0] ?? executingDecision.requestedBy) as UserId,
            orgRole: 'owner',
            roles: [],
          },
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
    this.#pendingActions.delete(approvalId);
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

  #hydrateApprovalRecord(approval: ConversationApprovalRecord): void {
    const meta: GatewayApprovalActionMeta = {
      messageId: approval.messageId,
      action: approval.action,
      actionPayload: approval.actionPayload ?? {},
      requestedTo: approval.requestedTo,
    };
    this.#actionMeta.set(approval.id, meta);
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
      revision: 1,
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
                revision: 1,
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
    input: {
      readonly id?: string;
      readonly conversationId: ConversationId;
      readonly messageId: MessageId;
      readonly action: string;
      readonly actionPayload?: Readonly<Record<string, unknown>>;
      readonly requestedBy: string;
      readonly requestedTo: UserId;
      readonly expiresInMs?: number;
      readonly executeAuthorizedAction?: () => Promise<void>;
    },
  ): ConversationApprovalRecord {
    this.#conversations.getConversation(ctx, input.conversationId);
    const now = this.#now();
    const id = input.id?.trim() || `apr-${crypto.randomUUID()}`;
    this.#assertApprovalIdAvailable(id);
    const meta: GatewayApprovalActionMeta = {
      messageId: input.messageId,
      action: input.action.trim(),
      actionPayload: input.actionPayload ?? {},
      requestedTo: input.requestedTo,
    };
    this.#actionMeta.set(id, meta);
    if (input.executeAuthorizedAction) {
      this.#pendingActions.set(id, input.executeAuthorizedAction);
    }

    let decision: DecisionRequest;
    try {
      decision = this.#decisions.createAndPublish(this.#toDecisionCtx(ctx), {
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
        requestedBy: input.requestedBy.trim(),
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
      });
    } catch (error: unknown) {
      this.#discardUnpersistedApprovalDraft(ctx.orgId, id);
      this.#mapDecisionError(error);
    }

    const record = deriveLegacyApprovalRecord(decision, meta);
    this.#conversations.store.saveApproval(record);
    this.#recordAudit(record, input.requestedBy, 'approval.requested', now);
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

  /**
   * Async variant supporting policy rules that resolve via `auto_allow` with
   * real `DecisionExecutor` execution before returning.
   */
  async requestApprovalAsync(
    ctx: ConversationAuthContext,
    input: {
      readonly id?: string;
      readonly conversationId: ConversationId;
      readonly messageId: MessageId;
      readonly action: string;
      readonly actionPayload?: Readonly<Record<string, unknown>>;
      readonly requestedBy: string;
      readonly requestedTo: UserId;
      readonly expiresInMs?: number;
      readonly executeAuthorizedAction?: () => Promise<void>;
    },
  ): Promise<ConversationApprovalRecord> {
    this.#conversations.getConversation(ctx, input.conversationId);
    const now = this.#now();
    const id = input.id?.trim() || `apr-${crypto.randomUUID()}`;
    this.#assertApprovalIdAvailable(id);
    const meta: GatewayApprovalActionMeta = {
      messageId: input.messageId,
      action: input.action.trim(),
      actionPayload: input.actionPayload ?? {},
      requestedTo: input.requestedTo,
    };
    this.#actionMeta.set(id, meta);
    if (input.executeAuthorizedAction) {
      this.#pendingActions.set(id, input.executeAuthorizedAction);
    }

    let decision: DecisionRequest;
    try {
      decision = await this.#decisions.createAndPublishAsync(this.#toDecisionCtx(ctx), {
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
        requestedBy: input.requestedBy.trim(),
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
      });
    } catch (error: unknown) {
      this.#discardUnpersistedApprovalDraft(ctx.orgId, id);
      this.#mapDecisionError(error);
    }

    const record = deriveLegacyApprovalRecord(decision, meta);
    this.#conversations.store.saveApproval(record);
    this.#recordAudit(record, input.requestedBy, 'approval.requested', now);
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

      this.#pendingActions.delete(updated.id);
      const derived = deriveLegacyApprovalRecord(updated, meta);
      this.#conversations.store.saveApproval(derived);
      if (derived.status === 'rejected') {
        this.#recordAudit(derived, ctx.userId, 'approval.rejected', updated.updatedAt);
      } else {
        this.#recordAudit(derived, ctx.userId, 'approval.approved', derived.decidedAt ?? updated.updatedAt);
        this.#recordAudit(derived, ctx.userId, 'approval.executed', derived.executedAt ?? updated.updatedAt);
      }
      this.#publishApprovalOutcomeEvent(derived);
      return derived;
    } catch (error: unknown) {
      try {
        const latest = this.#decisions.getRequest(decisionCtx, current.id);
        const derived = deriveLegacyApprovalRecord(latest, meta);
        this.#conversations.store.saveApproval(derived);
        if (derived.status === 'expired') {
          this.#pendingActions.delete(derived.id);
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
      this.#pendingActions.delete(derived.id);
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
      deriveLegacyApprovalRecord(decision, this.#actionMeta.get(decision.id)),
    );
  }

  listApprovalsForSurface(
    ctx: ConversationAuthContext,
    conversationId: ConversationId,
    surface: string,
  ): ConversationApprovalSurfaceList {
    const decisions = this.#listDecisionRequests(ctx, conversationId);
    return {
      approvals: decisions.map((decision) =>
        deriveLegacyApprovalRecord(decision, this.#actionMeta.get(decision.id)),
      ),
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
