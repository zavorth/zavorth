import type { OrgId } from '../../../../packages/gateway-client-core/src/protocol.js';
import type {
  DecisionAnswer,
  DecisionEvent,
  DecisionReceipt,
  DecisionRequest,
} from '../../../contracts/decision/DecisionContract.js';
import { DecisionError } from '../domain/DecisionErrors.js';
import type {
  DecisionExecutionRecord,
  DecisionListFilter,
  DecisionStorePort,
} from './DecisionStore.js';

export class InMemoryDecisionStore implements DecisionStorePort {
  readonly #requests = new Map<string, DecisionRequest>();
  readonly #answers: Array<DecisionAnswer & { readonly decisionId: string }> = [];
  readonly #events: DecisionEvent[] = [];
  readonly #seqByOrg = new Map<string, number>();
  readonly #executions = new Map<string, DecisionExecutionRecord>();
  readonly #idempotencyKeys = new Map<string, string>();
  readonly #receipts = new Map<string, DecisionReceipt[]>();

  saveRequest(request: DecisionRequest): void {
    const existing = this.#requests.get(request.id);
    if (existing && existing.orgId !== request.orgId) {
      throw new DecisionError(
        'conflict',
        `Decision '${request.id}' already belongs to another organization.`,
      );
    }
    this.#requests.set(request.id, request);
  }

  findOrgByDecisionId(decisionId: string): OrgId | null {
    return this.#requests.get(decisionId)?.orgId ?? null;
  }

  getRequest(orgId: OrgId, decisionId: string): DecisionRequest | null {
    const found = this.#requests.get(decisionId);
    if (!found || found.orgId !== orgId) return null;
    return found;
  }

  listRequests(filter: DecisionListFilter): readonly DecisionRequest[] {
    const results: DecisionRequest[] = [];
    for (const req of this.#requests.values()) {
      if (req.orgId !== filter.orgId) continue;
      if (filter.conversationId && req.conversationId !== filter.conversationId) continue;
      if (filter.state && req.state !== filter.state) continue;
      if (filter.groupKey && req.groupKey !== filter.groupKey) continue;
      results.push(req);
    }
    results.sort((a, b) => (b.priority - a.priority) || (a.createdAt - b.createdAt));
    if (filter.limit && filter.limit > 0) {
      return results.slice(0, filter.limit);
    }
    return results;
  }

  saveAnswer(answer: DecisionAnswer & { readonly decisionId: string }): void {
    this.#answers.push(answer);
  }

  getAnswers(decisionId: string): readonly DecisionAnswer[] {
    return this.#answers
      .filter((a) => a.decisionId === decisionId)
      .map(({ decisionId: _ignored, ...rest }) => rest);
  }

  nextEventSeq(orgId: OrgId): number {
    const next = (this.#seqByOrg.get(orgId) ?? 0) + 1;
    this.#seqByOrg.set(orgId, next);
    return next;
  }

  saveEvent(event: DecisionEvent): void {
    this.#events.push(event);
    const prevSeq = this.#seqByOrg.get(event.orgId) ?? 0;
    if (event.seq > prevSeq) {
      this.#seqByOrg.set(event.orgId, event.seq);
    }
  }

  listEvents(orgId: OrgId, sinceSeq = 0): readonly DecisionEvent[] {
    return this.#events
      .filter((e) => e.orgId === orgId && e.seq > sinceSeq)
      .sort((a, b) => a.seq - b.seq);
  }

  recordExecutionStart(
    record: Omit<DecisionExecutionRecord, 'finishedAt' | 'outcome' | 'error'>,
  ): void {
    const existingOwner = this.#idempotencyKeys.get(record.idempotencyKey);
    if (existingOwner && existingOwner !== record.decisionId) {
      throw new DecisionError(
        'conflict',
        `Duplicate execution idempotency key '${record.idempotencyKey}'.`,
      );
    }
    this.#idempotencyKeys.set(record.idempotencyKey, record.decisionId);
    this.#executions.set(record.decisionId, {
      ...record,
      finishedAt: null,
      outcome: 'executing',
      error: null,
    });
  }

  finishExecution(input: {
    readonly decisionId: string;
    readonly outcome: 'completed' | 'failed' | 'uncertain';
    readonly finishedAt: number;
    readonly error: string | null;
  }): void {
    const current = this.#executions.get(input.decisionId);
    if (!current) {
      throw new DecisionError('not_found', `Execution for '${input.decisionId}' not found.`);
    }
    this.#executions.set(input.decisionId, {
      ...current,
      outcome: input.outcome,
      finishedAt: input.finishedAt,
      error: input.error,
    });
  }

  getExecution(decisionId: string): DecisionExecutionRecord | null {
    return this.#executions.get(decisionId) ?? null;
  }

  saveReceipt(receipt: DecisionReceipt): void {
    const list = this.#receipts.get(receipt.decisionId) ?? [];
    list.push(receipt);
    this.#receipts.set(receipt.decisionId, list);
  }

  listReceipts(decisionId: string): readonly DecisionReceipt[] {
    return [...(this.#receipts.get(decisionId) ?? [])];
  }

  countRecentByRequester(orgId: OrgId, requestedBy: string, sinceAt: number): number {
    let count = 0;
    for (const req of this.#requests.values()) {
      if (req.orgId === orgId && req.requestedBy === requestedBy && req.createdAt >= sinceAt) {
        count += 1;
      }
    }
    return count;
  }

  close(): void {
    // No external resources held in memory.
  }
}
