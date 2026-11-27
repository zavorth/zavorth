import crypto from 'node:crypto';
import type { OrgId } from '../../../../packages/gateway-client-core/src/protocol.js';
import type {
  DecisionReceipt,
  DecisionRequest,
} from '../../../contracts/decision/DecisionContract.js';
import {
  DecisionError,
  DecisionPreExecutionError,
} from '../domain/DecisionErrors.js';
import { assertDecisionTransition } from '../domain/DecisionState.js';
import type { DecisionEventBus } from '../infrastructure/DecisionEventBus.js';
import type { DecisionStorePort } from '../infrastructure/DecisionStore.js';

export type DecisionActionHandler = (
  request: DecisionRequest,
  context: { readonly idempotencyKey: string },
) => Promise<void>;

export function buildDecisionIdempotencyKey(orgId: OrgId, decisionId: string): string {
  return `decision:${orgId}:${decisionId}`;
}

export class DecisionExecutor {
  readonly #store: DecisionStorePort;
  readonly #eventBus: DecisionEventBus;
  readonly #handlers = new Map<string, DecisionActionHandler>();
  readonly #now: () => number;

  constructor(
    store: DecisionStorePort,
    eventBus: DecisionEventBus,
    now: () => number = () => Date.now(),
  ) {
    this.#store = store;
    this.#eventBus = eventBus;
    this.#now = now;
  }

  register(executorRef: string, handler: DecisionActionHandler): void {
    this.#handlers.set(executorRef, handler);
  }

  #resolveHandler(executorRef: string): DecisionActionHandler | null {
    const exact = this.#handlers.get(executorRef);
    if (exact) return exact;
    const prefix = executorRef.split(':')[0];
    if (prefix) {
      return this.#handlers.get(`${prefix}:*`) ?? null;
    }
    return null;
  }

  async execute(
    request: DecisionRequest,
    actor: string,
    overrideHandler?: DecisionActionHandler,
    options?: { readonly allowRetryFromFailed?: boolean },
  ): Promise<DecisionRequest> {
    if (!request.execution || !request.execution.required) {
      assertDecisionTransition(request.state, 'completed');
      const now = this.#now();
      const completed: DecisionRequest = {
        ...request,
        state: 'completed',
        updatedAt: now,
      };
      this.#store.saveRequest(completed);
      const receipt: DecisionReceipt = {
        id: `rcpt-${crypto.randomUUID()}`,
        decisionId: completed.id,
        kind: 'execution',
        outcome: 'completed',
        summary: 'No execution required; decision completed.',
        actor,
        at: now,
      };
      this.#store.saveReceipt(receipt);
      const withReceipt: DecisionRequest = {
        ...completed,
        receipts: [...completed.receipts, receipt],
      };
      this.#store.saveRequest(withReceipt);
      this.#eventBus.publish({
        orgId: withReceipt.orgId,
        conversationId: withReceipt.conversationId,
        type: 'decision.completed',
        decisionId: withReceipt.id,
        revision: withReceipt.revision,
        payload: { state: 'completed' },
      });
      return withReceipt;
    }

    if (request.state === 'uncertain') {
      throw new DecisionError(
        'pending',
        'Decision execution outcome is uncertain; reconcile before retrying.',
      );
    }

    const existingExecution = this.#store.getExecution(request.id);
    if (existingExecution?.outcome === 'executing') {
      throw new DecisionError('pending', 'Decision execution is currently in flight.');
    }
    if (existingExecution?.outcome === 'uncertain') {
      throw new DecisionError(
        'pending',
        'Decision execution outcome is uncertain; reconcile before retrying.',
      );
    }

    const idempotencyKey =
      request.execution.idempotencyKey || buildDecisionIdempotencyKey(request.orgId, request.id);
    const handler = overrideHandler ?? this.#resolveHandler(request.execution.executorRef);
    if (!handler) {
      throw new DecisionPreExecutionError(
        `No decision executor registered for '${request.execution.executorRef}'.`,
      );
    }

    if (!(options?.allowRetryFromFailed && request.state === 'failed')) {
      assertDecisionTransition(request.state, 'executing');
    }
    const startedAt = this.#now();
    this.#store.recordExecutionStart({
      decisionId: request.id,
      idempotencyKey,
      executorRef: request.execution.executorRef,
      startedAt,
    });

    const executing: DecisionRequest = {
      ...request,
      state: 'executing',
      updatedAt: startedAt,
    };
    this.#store.saveRequest(executing);
    this.#eventBus.publish({
      orgId: executing.orgId,
      conversationId: executing.conversationId,
      type: 'decision.executing',
      decisionId: executing.id,
      revision: executing.revision,
      payload: { state: 'executing', executorRef: request.execution.executorRef },
    });

    try {
      await handler(executing, { idempotencyKey });
      const finishedAt = this.#now();
      this.#store.finishExecution({
        decisionId: executing.id,
        outcome: 'completed',
        finishedAt,
        error: null,
      });
      const receipt: DecisionReceipt = {
        id: `rcpt-${crypto.randomUUID()}`,
        decisionId: executing.id,
        kind: 'execution',
        outcome: 'completed',
        summary: `Executed '${request.execution.executorRef}' cleanly.`,
        actor,
        at: finishedAt,
      };
      this.#store.saveReceipt(receipt);
      const completed: DecisionRequest = {
        ...executing,
        state: 'completed',
        receipts: [...executing.receipts, receipt],
        updatedAt: finishedAt,
      };
      this.#store.saveRequest(completed);
      this.#eventBus.publish({
        orgId: completed.orgId,
        conversationId: completed.conversationId,
        type: 'decision.completed',
        decisionId: completed.id,
        revision: completed.revision,
        payload: { state: 'completed' },
      });
      return completed;
    } catch (error: unknown) {
      const finishedAt = this.#now();
      const message = error instanceof Error ? error.message : String(error);
      // Fail-closed: only explicit pre-execution failures allow retry as 'failed'.
      const outcome: 'failed' | 'uncertain' =
        error instanceof DecisionPreExecutionError ? 'failed' : 'uncertain';

      this.#store.finishExecution({
        decisionId: executing.id,
        outcome,
        finishedAt,
        error: message,
      });
      const receipt: DecisionReceipt = {
        id: `rcpt-${crypto.randomUUID()}`,
        decisionId: executing.id,
        kind: 'execution',
        outcome,
        summary: message,
        actor,
        at: finishedAt,
      };
      this.#store.saveReceipt(receipt);
      const failedOrUncertain: DecisionRequest = {
        ...executing,
        state: outcome,
        receipts: [...executing.receipts, receipt],
        updatedAt: finishedAt,
      };
      this.#store.saveRequest(failedOrUncertain);
      this.#eventBus.publish({
        orgId: failedOrUncertain.orgId,
        conversationId: failedOrUncertain.conversationId,
        type: outcome === 'failed' ? 'decision.failed' : 'decision.uncertain',
        decisionId: failedOrUncertain.id,
        revision: failedOrUncertain.revision,
        payload: { state: outcome, error: message },
      });
      throw error;
    }
  }
}
