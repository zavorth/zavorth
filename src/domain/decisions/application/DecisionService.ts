import crypto from 'node:crypto';
import type { ConversationId, OrgId, UserId } from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  DECISION_CONTRACT_VERSION,
  DecisionRequestZod,
  type DecisionAnswer,
  type DecisionApprovers,
  type DecisionExecutionSpec,
  type DecisionOptionSource,
  type DecisionPurpose,
  type DecisionQuestion,
  type DecisionReceipt,
  type DecisionRequest,
  type DecisionRiskLevel,
  type DecisionScope,
  type SurfaceResponseBlock,
} from '../../../contracts/decision/DecisionContract.js';
import { DecisionError } from '../domain/DecisionErrors.js';
import { isOwnerRole } from '../../governance/domain/actors/OwnerAuthority.js';
import { assertDecisionTransition } from '../domain/DecisionState.js';
import type { DecisionEventBus } from '../infrastructure/DecisionEventBus.js';
import type { DecisionListFilter, DecisionStorePort } from '../infrastructure/DecisionStore.js';
import {
  buildDecisionIdempotencyKey,
  DecisionExecutor,
  type DecisionActionHandler,
} from './DecisionExecutor.js';
import { DecisionPolicyEngine } from './DecisionPolicyEngine.js';

export interface DecisionActorContext {
  readonly orgId: OrgId;
  readonly userId: UserId;
  readonly orgRole?: 'owner' | 'admin' | 'member';
  readonly roles?: readonly string[];
}

export interface CreateDecisionInput {
  readonly id?: string;
  readonly conversationId?: ConversationId;
  readonly correlationId?: string;
  readonly purpose: DecisionPurpose;
  readonly optionSource: DecisionOptionSource;
  readonly title: string;
  readonly description?: string;
  readonly blocks?: readonly SurfaceResponseBlock[];
  readonly questions: readonly DecisionQuestion[];
  readonly defaultOptionId?: string;
  readonly allowDefer?: boolean;
  readonly requestedBy: string;
  readonly approvers?: DecisionApprovers;
  readonly scope?: DecisionScope;
  readonly riskLevel?: DecisionRiskLevel;
  readonly ownerOnly?: boolean;
  readonly expiresAt?: number | null;
  readonly revision?: number;
  readonly supersedes?: string;
  readonly groupKey?: string;
  readonly priority?: number;
  readonly execution?: DecisionExecutionSpec;
}

export interface SubmitDecisionAnswerItem {
  readonly questionId: string;
  readonly selectedOptionIds: readonly string[];
  readonly writeInText?: string;
  readonly expectedActionPayload?: Readonly<Record<string, unknown>>;
}

export interface DecisionServiceOptions {
  readonly store: DecisionStorePort;
  readonly eventBus: DecisionEventBus;
  readonly policyEngine?: DecisionPolicyEngine;
  readonly executor?: DecisionExecutor;
  readonly now?: () => number;
  readonly maxRequestsPerHourPerRequester?: number;
}

export class DecisionService {
  readonly #store: DecisionStorePort;
  readonly #eventBus: DecisionEventBus;
  readonly #policy: DecisionPolicyEngine;
  readonly #executor: DecisionExecutor;
  readonly #now: () => number;
  readonly #maxPerHour: number;

  constructor(options: DecisionServiceOptions) {
    this.#store = options.store;
    this.#eventBus = options.eventBus;
    this.#policy = options.policyEngine ?? new DecisionPolicyEngine();
    this.#executor = options.executor ?? new DecisionExecutor(options.store, options.eventBus, options.now);
    this.#now = options.now ?? (() => Date.now());
    this.#maxPerHour = options.maxRequestsPerHourPerRequester ?? 100;
  }

  get executor(): DecisionExecutor {
    return this.#executor;
  }

  get store(): DecisionStorePort {
    return this.#store;
  }

  get eventBus(): DecisionEventBus {
    return this.#eventBus;
  }

  /**
   * Hydrates a persisted DecisionRequest (e.g. from restart snapshot) without
   * emitting duplicate creation events.
   */
  restoreRequest(request: DecisionRequest): void {
    DecisionRequestZod.parse(request);
    this.#store.saveRequest(request);
  }

  createAndPublish(ctx: DecisionActorContext, input: CreateDecisionInput): DecisionRequest {
    const { pending, autoAllow } = this.#buildPendingRequest(ctx, input);
    if (autoAllow && pending.execution?.required) {
      // Rejected before anything is persisted or published: a synchronous
      // caller cannot run the execution, so no orphan pending card may remain.
      throw new DecisionError(
        'validation',
        'auto_allow with execution.required must use createAndPublishAsync so execution runs before completion.',
      );
    }
    this.#publishPendingRequest(pending);
    if (!autoAllow) {
      return pending;
    }
    return this.#completeAutoAllowSync(pending, autoAllow.reason);
  }

  async createAndPublishAsync(
    ctx: DecisionActorContext,
    input: CreateDecisionInput,
  ): Promise<DecisionRequest> {
    const { pending, autoAllow } = this.#buildPendingRequest(ctx, input);
    this.#publishPendingRequest(pending);
    if (!autoAllow) {
      return pending;
    }
    const answered = this.#transitionPendingToAutoAnswered(pending, autoAllow.reason);
    return this.#executor.execute(answered, 'policy');
  }

  #publishPendingRequest(pending: DecisionRequest): void {
    this.#store.saveRequest(pending);
    for (const receipt of pending.receipts) {
      this.#store.saveReceipt(receipt);
    }
    this.#eventBus.publish({
      orgId: pending.orgId,
      conversationId: pending.conversationId,
      type: 'decision.requested',
      decisionId: pending.id,
      revision: pending.revision,
      payload: {
        purpose: pending.purpose,
        optionSource: pending.optionSource,
        title: pending.title,
      },
    });
  }

  #buildPendingRequest(
    ctx: DecisionActorContext,
    input: CreateDecisionInput,
  ): {
    readonly pending: DecisionRequest;
    readonly autoAllow?: { readonly reason: string };
  } {
    const now = this.#now();
    const recentCount = this.#store.countRecentByRequester(
      ctx.orgId,
      input.requestedBy,
      now - 60 * 60 * 1_000,
    );
    if (recentCount >= this.#maxPerHour) {
      throw new DecisionError(
        'rate_limited',
        `Requester '${input.requestedBy}' exceeded the decision rate limit (${this.#maxPerHour}/hour).`,
      );
    }

    const id = input.id?.trim() || `dec-${crypto.randomUUID()}`;
    if (input.id?.trim() && this.#store.findOrgByDecisionId(id) !== null) {
      throw new DecisionError('conflict', `Decision '${id}' already exists.`);
    }
    const callerSuppliedActionPayload = input.questions.some((q) =>
      q.options.some((opt) => opt.actionPayload !== undefined),
    );
    if (callerSuppliedActionPayload) {
      throw new DecisionError(
        'validation',
        'Caller-supplied options cannot attach actionPayload; constrained options must be generated by policy.',
      );
    }
    const execution = input.execution
      ? {
          ...input.execution,
          idempotencyKey:
            input.execution.idempotencyKey || buildDecisionIdempotencyKey(ctx.orgId, id),
        }
      : undefined;

    const candidate: Omit<DecisionRequest, 'state' | 'answers' | 'receipts' | 'version'> = {
      id,
      orgId: ctx.orgId,
      ...(input.conversationId ? { conversationId: input.conversationId } : {}),
      correlationId: input.correlationId ?? `corr-${id}`,
      purpose: input.purpose,
      optionSource: input.optionSource,
      title: input.title,
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.blocks ? { blocks: input.blocks } : {}),
      questions: input.questions,
      ...(input.defaultOptionId ? { defaultOptionId: input.defaultOptionId } : {}),
      allowDefer: input.allowDefer ?? false,
      requestedBy: input.requestedBy,
      ...(input.approvers ? { approvers: input.approvers } : {}),
      scope: input.scope ?? 'once',
      riskLevel: input.riskLevel ?? 'low',
      ownerOnly: input.ownerOnly ?? false,
      expiresAt: input.expiresAt ?? null,
      revision: input.revision ?? 1,
      ...(input.supersedes ? { supersedes: input.supersedes } : {}),
      ...(input.groupKey ? { groupKey: input.groupKey } : {}),
      priority: input.priority ?? 0,
      ...(execution ? { execution } : {}),
      createdAt: now,
      updatedAt: now,
    };

    const policyResult = this.#policy.evaluate({
      candidate,
      actor: {
        orgId: ctx.orgId,
        userId: ctx.userId,
        role: ctx.orgRole,
      },
    });

    if (policyResult.outcome === 'deny') {
      throw new DecisionError('forbidden', policyResult.reason);
    }

    const effectiveQuestions: readonly DecisionQuestion[] =
      policyResult.optionSource === 'constrained'
        ? candidate.questions.map((question) => ({
            ...question,
            options: policyResult.options,
          }))
        : candidate.questions;

    const draft: DecisionRequest = {
      version: DECISION_CONTRACT_VERSION,
      ...candidate,
      optionSource: policyResult.optionSource,
      questions: effectiveQuestions,
      state: 'draft',
      answers: [],
      receipts: [],
    };

    DecisionRequestZod.parse(draft);
    assertDecisionTransition('draft', 'pending');

    const receipt: DecisionReceipt = {
      id: `rcpt-${crypto.randomUUID()}`,
      decisionId: draft.id,
      kind: 'decision',
      outcome: 'pending',
      summary: `Decision requested by '${draft.requestedBy}'.`,
      actor: draft.requestedBy,
      at: now,
    };

    const pending: DecisionRequest = {
      ...draft,
      state: 'pending',
      receipts: [receipt],
      updatedAt: now,
    };
    return {
      pending,
      ...(policyResult.outcome === 'auto_allow'
        ? { autoAllow: { reason: policyResult.reason } }
        : {}),
    };
  }

  #transitionPendingToAutoAnswered(pending: DecisionRequest, reason: string): DecisionRequest {
    const now = this.#now();
    assertDecisionTransition(pending.state, 'answered');
    const decisionReceipt: DecisionReceipt = {
      id: `rcpt-${crypto.randomUUID()}`,
      decisionId: pending.id,
      kind: 'decision',
      outcome: 'answered',
      summary: `Auto-allowed by policy: ${reason}`,
      actor: 'policy',
      at: now,
    };
    this.#store.saveReceipt(decisionReceipt);
    const answered: DecisionRequest = {
      ...pending,
      state: 'answered',
      receipts: [...pending.receipts, decisionReceipt],
      updatedAt: now,
    };
    this.#store.saveRequest(answered);
    this.#eventBus.publish({
      orgId: answered.orgId,
      conversationId: answered.conversationId,
      type: 'decision.answered',
      decisionId: answered.id,
      revision: answered.revision,
      payload: { state: 'answered', autoAllowed: true, reason },
    });
    return answered;
  }

  #completeAutoAllowSync(pending: DecisionRequest, reason: string): DecisionRequest {
    const answered = this.#transitionPendingToAutoAnswered(pending, reason);
    const now = this.#now();
    assertDecisionTransition(answered.state, 'completed');
    const execReceipt: DecisionReceipt = {
      id: `rcpt-${crypto.randomUUID()}`,
      decisionId: answered.id,
      kind: 'execution',
      outcome: 'completed',
      summary: 'No execution required; auto-allowed decision completed.',
      actor: 'policy',
      at: now,
    };
    this.#store.saveReceipt(execReceipt);
    const completed: DecisionRequest = {
      ...answered,
      state: 'completed',
      receipts: [...answered.receipts, execReceipt],
      updatedAt: now,
    };
    this.#store.saveRequest(completed);
    this.#eventBus.publish({
      orgId: completed.orgId,
      conversationId: completed.conversationId,
      type: 'decision.completed',
      decisionId: completed.id,
      revision: completed.revision,
      payload: { state: 'completed', autoAllowed: true, reason },
    });
    return completed;
  }

  getRequest(ctx: DecisionActorContext, decisionId: string): DecisionRequest {
    const found = this.#store.getRequest(ctx.orgId, decisionId);
    if (!found) {
      throw new DecisionError('not_found', `Decision '${decisionId}' not found.`);
    }
    return found;
  }

  listRequests(
    ctx: DecisionActorContext,
    filter: Omit<DecisionListFilter, 'orgId'> = {},
  ): readonly DecisionRequest[] {
    return this.#store.listRequests({ ...filter, orgId: ctx.orgId });
  }

  async answer(
    ctx: DecisionActorContext,
    input: {
      readonly decisionId: string;
      readonly revision: number;
      readonly answers: readonly SubmitDecisionAnswerItem[];
      readonly deny?: boolean;
      readonly executeHandler?: DecisionActionHandler;
    },
  ): Promise<DecisionRequest> {
    const current = this.getRequest(ctx, input.decisionId);
    const now = this.#now();

    if (current.state !== 'pending') {
      if (current.state === 'uncertain') {
        throw new DecisionError(
          'pending',
          'Decision execution outcome is uncertain; reconcile before retrying.',
        );
      }
      throw new DecisionError(
        'conflict',
        `Decision '${current.id}' is in state '${current.state}' and cannot be answered.`,
      );
    }

    if (input.revision !== current.revision) {
      throw new DecisionError(
        'conflict',
        `Stale revision ${input.revision}; current revision is ${current.revision}.`,
      );
    }

    if (current.expiresAt !== null && now > current.expiresAt) {
      assertDecisionTransition(current.state, 'expired');
      const receipt: DecisionReceipt = {
        id: `rcpt-${crypto.randomUUID()}`,
        decisionId: current.id,
        kind: 'decision',
        outcome: 'expired',
        summary: 'Decision expired before response.',
        actor: 'system',
        at: now,
      };
      const expired: DecisionRequest = {
        ...current,
        state: 'expired',
        receipts: [...current.receipts, receipt],
        updatedAt: now,
      };
      this.#store.saveRequest(expired);
      this.#store.saveReceipt(receipt);
      this.#eventBus.publish({
        orgId: expired.orgId,
        conversationId: expired.conversationId,
        type: 'decision.expired',
        decisionId: expired.id,
        revision: expired.revision,
        payload: { state: 'expired' },
      });
      throw new DecisionError('expired', `Decision '${current.id}' has expired.`);
    }

    this.assertActorAuthorized(ctx, current);

    if (input.deny) {
      assertDecisionTransition(current.state, 'denied');
      const receipt: DecisionReceipt = {
        id: `rcpt-${crypto.randomUUID()}`,
        decisionId: current.id,
        kind: 'decision',
        outcome: 'denied',
        summary: `Denied by '${ctx.userId}'.`,
        actor: ctx.userId,
        at: now,
      };
      const denied: DecisionRequest = {
        ...current,
        state: 'denied',
        receipts: [...current.receipts, receipt],
        updatedAt: now,
      };
      this.#store.saveRequest(denied);
      this.#store.saveReceipt(receipt);
      this.#eventBus.publish({
        orgId: denied.orgId,
        conversationId: denied.conversationId,
        type: 'decision.updated',
        decisionId: denied.id,
        revision: denied.revision,
        payload: { state: 'denied', actor: ctx.userId },
      });
      return denied;
    }

    const answerByQuestionId = new Map<string, SubmitDecisionAnswerItem>();
    for (const item of input.answers) {
      if (answerByQuestionId.has(item.questionId)) {
        throw new DecisionError(
          'validation',
          `Duplicate answer for questionId '${item.questionId}'.`,
        );
      }
      answerByQuestionId.set(item.questionId, item);
    }
    for (const question of current.questions) {
      if (!answerByQuestionId.has(question.id)) {
        throw new DecisionError(
          'validation',
          `Missing answer for required question '${question.id}'.`,
        );
      }
    }

    const validatedAnswers: DecisionAnswer[] = [];
    for (const item of input.answers) {
      const question = current.questions.find((q) => q.id === item.questionId);
      if (!question) {
        throw new DecisionError(
          'validation',
          `Unknown questionId '${item.questionId}' for revision ${current.revision}.`,
        );
      }
      if (!question.isMultiSelect && item.selectedOptionIds.length > 1) {
        throw new DecisionError(
          'validation',
          `Question '${question.id}' does not allow multiple selections.`,
        );
      }
      if (item.selectedOptionIds.length === 0 && (!question.allowWriteIn || !item.writeInText?.trim())) {
        throw new DecisionError(
          'validation',
          `Question '${question.id}' requires at least one option or write-in text.`,
        );
      }
      for (const optionId of item.selectedOptionIds) {
        const option = question.options.find((opt) => opt.id === optionId);
        if (!option) {
          throw new DecisionError(
            'validation',
            `Option '${optionId}' does not exist in question '${question.id}' at revision ${current.revision}.`,
          );
        }
        if (item.expectedActionPayload !== undefined) {
          const expected = JSON.stringify(option.actionPayload ?? null);
          const actual = JSON.stringify(item.expectedActionPayload);
          if (expected !== actual) {
            throw new DecisionError(
              'conflict',
              `Option '${optionId}' actionPayload does not match revision ${current.revision}.`,
            );
          }
        }
      }
      const answerRecord: DecisionAnswer = {
        questionId: question.id,
        selectedOptionIds: [...item.selectedOptionIds],
        ...(item.writeInText !== undefined ? { writeInText: item.writeInText } : {}),
        answeredBy: ctx.userId,
        answeredAt: now,
        revision: current.revision,
      };
      validatedAnswers.push(answerRecord);
    }

    for (const answerRecord of validatedAnswers) {
      this.#store.saveAnswer({ ...answerRecord, decisionId: current.id });
    }

    assertDecisionTransition(current.state, 'answered');
    const decisionReceipt: DecisionReceipt = {
      id: `rcpt-${crypto.randomUUID()}`,
      decisionId: current.id,
      kind: 'decision',
      outcome: 'answered',
      summary: `Answered by '${ctx.userId}'.`,
      actor: ctx.userId,
      at: now,
    };
    this.#store.saveReceipt(decisionReceipt);

    const answered: DecisionRequest = {
      ...current,
      state: 'answered',
      answers: [...current.answers, ...validatedAnswers],
      receipts: [...current.receipts, decisionReceipt],
      updatedAt: now,
    };
    this.#store.saveRequest(answered);
    this.#eventBus.publish({
      orgId: answered.orgId,
      conversationId: answered.conversationId,
      type: 'decision.answered',
      decisionId: answered.id,
      revision: answered.revision,
      payload: { state: 'answered', answeredBy: ctx.userId },
    });

    if (answered.execution?.required) {
      return this.#executor.execute(answered, ctx.userId, input.executeHandler);
    }
    return this.#executor.execute(answered, ctx.userId);
  }

  async retryFailedExecution(
    ctx: DecisionActorContext,
    input: {
      readonly decisionId: string;
      readonly executeHandler?: DecisionActionHandler;
    },
  ): Promise<DecisionRequest> {
    const current = this.getRequest(ctx, input.decisionId);
    this.assertActorAuthorized(ctx, current);
    if (current.state === 'uncertain') {
      throw new DecisionError(
        'pending',
        'Decision execution outcome is uncertain; reconcile before retrying.',
      );
    }
    if (current.state !== 'failed') {
      throw new DecisionError(
        'conflict',
        `Cannot retry execution from state '${current.state}'.`,
      );
    }
    return this.#executor.execute(current, ctx.userId, input.executeHandler, {
      allowRetryFromFailed: true,
    });
  }

  reconcile(
    ctx: DecisionActorContext,
    input: {
      readonly decisionId: string;
      readonly outcome: 'completed' | 'failed';
      readonly evidence: string;
    },
  ): DecisionRequest {
    const current = this.getRequest(ctx, input.decisionId);
    this.assertActorAuthorized(ctx, current);

    if (current.state === input.outcome) {
      return current;
    }

    assertDecisionTransition(current.state, input.outcome, true);
    const now = this.#now();
    this.#store.finishExecution({
      decisionId: current.id,
      outcome: input.outcome,
      finishedAt: now,
      error: input.outcome === 'failed' ? input.evidence : null,
    });
    const receipt: DecisionReceipt = {
      id: `rcpt-${crypto.randomUUID()}`,
      decisionId: current.id,
      kind: 'execution',
      outcome: input.outcome,
      summary: input.evidence,
      actor: ctx.userId,
      at: now,
    };
    this.#store.saveReceipt(receipt);
    const reconciled: DecisionRequest = {
      ...current,
      state: input.outcome,
      receipts: [...current.receipts, receipt],
      updatedAt: now,
    };
    this.#store.saveRequest(reconciled);
    this.#eventBus.publish({
      orgId: reconciled.orgId,
      conversationId: reconciled.conversationId,
      type: input.outcome === 'completed' ? 'decision.completed' : 'decision.failed',
      decisionId: reconciled.id,
      revision: reconciled.revision,
      payload: { state: input.outcome, reconciledBy: ctx.userId, evidence: input.evidence },
    });
    return reconciled;
  }

  cancel(ctx: DecisionActorContext, decisionId: string, reason: string): DecisionRequest {
    const current = this.getRequest(ctx, decisionId);
    this.#assertActorCanCancel(ctx, current);
    assertDecisionTransition(current.state, 'cancelled');
    const now = this.#now();
    const receipt: DecisionReceipt = {
      id: `rcpt-${crypto.randomUUID()}`,
      decisionId: current.id,
      kind: 'decision',
      outcome: 'cancelled',
      summary: reason,
      actor: ctx.userId,
      at: now,
    };
    this.#store.saveReceipt(receipt);
    const cancelled: DecisionRequest = {
      ...current,
      state: 'cancelled',
      receipts: [...current.receipts, receipt],
      updatedAt: now,
    };
    this.#store.saveRequest(cancelled);
    this.#eventBus.publish({
      orgId: cancelled.orgId,
      conversationId: cancelled.conversationId,
      type: 'decision.cancelled',
      decisionId: cancelled.id,
      revision: cancelled.revision,
      payload: { state: 'cancelled', reason },
    });
    return cancelled;
  }

  #assertActorCanCancel(ctx: DecisionActorContext, request: DecisionRequest): void {
    if (ctx.orgId !== request.orgId) {
      throw new DecisionError('forbidden', 'Cross-organization decision access is denied.');
    }
    if (isOwnerRole(ctx.orgRole, 'actor') || ctx.userId === request.requestedBy) {
      return;
    }
    if (request.ownerOnly) {
      throw new DecisionError('forbidden', 'Only an organization owner or requester may cancel this card.');
    }
    this.assertActorAuthorized(ctx, request);
  }

  /**
   * Enforces the decision's approver policy for the given actor.
   *
   * Public so callers that project or short-circuit decision state (for
   * example the conversation approval facade) can authorize before returning
   * an idempotent result or a pre-check conflict, instead of leaking state to
   * actors who could never decide the card.
   */
  assertActorAuthorized(ctx: DecisionActorContext, request: DecisionRequest): void {
    if (ctx.orgId !== request.orgId) {
      throw new DecisionError('forbidden', 'Cross-organization decision access is denied.');
    }
    if (request.ownerOnly && !isOwnerRole(ctx.orgRole, 'actor')) {
      throw new DecisionError('forbidden', 'Only an organization owner may decide this card.');
    }
    if (request.approvers?.people && request.approvers.people.length > 0) {
      if (!request.approvers.people.includes(ctx.userId) && !isOwnerRole(ctx.orgRole, 'actor')) {
        throw new DecisionError('forbidden', 'Actor is not in the authorized approvers list.');
      }
    }
    if (request.approvers?.role) {
      const hasRole =
        ctx.orgRole === request.approvers.role ||
        (ctx.roles?.includes(request.approvers.role) ?? false) ||
        isOwnerRole(ctx.orgRole, 'actor');
      if (!hasRole) {
        throw new DecisionError('forbidden', `Actor lacks required role '${request.approvers.role}'.`);
      }
    }
  }
}
