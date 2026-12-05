import type { MessageId } from '../../../../packages/gateway-client-core/src/protocol.js';
import type {
  DecisionRequest,
  DecisionState,
} from '../../../contracts/decision/DecisionContract.js';
import type {
  ApprovalExecutionStatus,
  ConversationApprovalRecord,
  ConversationApprovalStatus,
} from '../../gateway/application/GatewayConversationApprovalService.js';
import { formatDecisionStateLabel } from '../application/DecisionProjection.js';

export interface GatewayApprovalActionMeta {
  readonly messageId: MessageId;
  readonly action: string;
  readonly actionPayload: Readonly<Record<string, unknown>>;
  readonly requestedTo: ConversationApprovalRecord['requestedTo'];
}

export function deriveLegacyApprovalRecord(
  decision: DecisionRequest,
  meta?: GatewayApprovalActionMeta,
): ConversationApprovalRecord {
  const firstAnswer = decision.answers[0];
  const lastExecReceipt = [...decision.receipts]
    .reverse()
    .find((r) => r.kind === 'execution');

  let status: ConversationApprovalStatus = 'pending';
  let executionStatus: ApprovalExecutionStatus = 'not_started';
  let executionError: string | null = null;
  let executedAt: number | null = null;

  switch (decision.state) {
    case 'pending':
    case 'draft':
      status = 'pending';
      executionStatus = 'not_started';
      break;
    case 'denied':
      status = 'rejected';
      executionStatus = 'not_started';
      break;
    case 'expired':
    case 'cancelled':
      status = 'expired';
      executionStatus = 'not_started';
      break;
    case 'answered':
      status = 'approved';
      executionStatus = 'not_started';
      break;
    case 'executing':
      status = 'approved';
      executionStatus = 'executing';
      break;
    case 'completed':
      status = 'approved';
      executionStatus = 'succeeded';
      executedAt = lastExecReceipt?.at ?? decision.updatedAt;
      break;
    case 'failed':
      status = 'approved';
      executionStatus = 'failed';
      executionError = lastExecReceipt?.summary ?? 'Execution failed.';
      break;
    case 'uncertain':
      status = 'approved';
      executionStatus = 'unknown';
      executionError = lastExecReceipt?.summary ?? 'Execution outcome is uncertain.';
      break;
  }

  return {
    id: decision.id,
    orgId: decision.orgId,
    conversationId: decision.conversationId ?? ('' as ConversationApprovalRecord['conversationId']),
    messageId: meta?.messageId ?? ('root' as MessageId),
    action: meta?.action ?? decision.title,
    actionPayload: meta?.actionPayload ?? {},
    requestedBy: decision.requestedBy,
    requestedTo:
      meta?.requestedTo ??
      decision.approvers?.people?.[0] ??
      (decision.requestedBy as ConversationApprovalRecord['requestedTo']),
    status,
    humanWaiting: decision.state === 'pending',
    executionStatus,
    executionError,
    stateLabel: formatDecisionStateLabel(decision.state),
    expiresAt: decision.expiresAt,
    createdAt: decision.createdAt,
    decidedAt:
      firstAnswer?.answeredAt ??
      (status === 'rejected' || status === 'expired' ? decision.updatedAt : null),
    decidedBy:
      firstAnswer?.answeredBy ??
      (status === 'rejected'
        ? ((decision.receipts.find((r) => r.outcome === 'denied')?.actor as
            | ConversationApprovalRecord['decidedBy']
            | undefined) ?? null)
        : null),
    executedAt,
    revision: decision.revision,
  };
}

export function mapLegacyApprovalStateToDecisionState(
  record: ConversationApprovalRecord,
): DecisionState {
  if (record.status === 'pending') return 'pending';
  if (record.status === 'rejected') return 'denied';
  if (record.status === 'expired') return 'expired';
  if (record.executionStatus === 'succeeded') return 'completed';
  if (record.executionStatus === 'failed') return 'failed';
  if (record.executionStatus === 'unknown') return 'uncertain';
  if (record.executionStatus === 'executing') return 'executing';
  return 'answered';
}
