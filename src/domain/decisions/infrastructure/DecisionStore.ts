import type { ConversationId, OrgId } from '../../../../packages/gateway-client-core/src/protocol.js';
import type {
  DecisionAnswer,
  DecisionEvent,
  DecisionReceipt,
  DecisionRequest,
  DecisionState,
} from '../../../contracts/decision/DecisionContract.js';

export interface DecisionListFilter {
  readonly orgId: OrgId;
  readonly conversationId?: ConversationId;
  readonly state?: DecisionState;
  readonly groupKey?: string;
  readonly limit?: number;
}

export interface DecisionExecutionRecord {
  readonly decisionId: string;
  readonly idempotencyKey: string;
  readonly executorRef: string;
  readonly startedAt: number;
  readonly finishedAt: number | null;
  readonly outcome: 'executing' | 'completed' | 'failed' | 'uncertain';
  readonly error: string | null;
}

export interface DecisionStorePort {
  saveRequest(request: DecisionRequest): void;
  getRequest(orgId: OrgId, decisionId: string): DecisionRequest | null;
  findOrgByDecisionId(decisionId: string): OrgId | null;
  listRequests(filter: DecisionListFilter): readonly DecisionRequest[];
  saveAnswer(answer: DecisionAnswer & { readonly decisionId: string }): void;
  getAnswers(decisionId: string): readonly DecisionAnswer[];
  saveEvent(event: DecisionEvent): void;
  listEvents(orgId: OrgId, sinceSeq?: number): readonly DecisionEvent[];
  nextEventSeq(orgId: OrgId): number;
  recordExecutionStart(record: Omit<DecisionExecutionRecord, 'finishedAt' | 'outcome' | 'error'>): void;
  finishExecution(input: {
    readonly decisionId: string;
    readonly outcome: 'completed' | 'failed' | 'uncertain';
    readonly finishedAt: number;
    readonly error: string | null;
  }): void;
  getExecution(decisionId: string): DecisionExecutionRecord | null;
  saveReceipt(receipt: DecisionReceipt): void;
  listReceipts(decisionId: string): readonly DecisionReceipt[];
  countRecentByRequester(orgId: OrgId, requestedBy: string, sinceAt: number): number;
  close(): void;
}
