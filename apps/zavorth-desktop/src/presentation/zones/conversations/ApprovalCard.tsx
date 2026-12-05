import React from 'react';
import {
  DecisionCard,
  type DecisionCardAnswerInput,
  type DecisionCardStatus,
} from '@zavorth/ui';
import type { ConversationApprovalItem } from '@/core/approval/ConversationApprovalContract';
import { useConversationText } from './conversationsI18n';

export interface ApprovalCardProps {
  readonly approval: ConversationApprovalItem;
  readonly busy?: boolean;
  readonly error?: string | null;
  readonly onApprove: (approvalId: string) => void;
  readonly onReject?: ((approvalId: string) => void) | undefined;
  readonly onAnswerDecision?: (
    decisionId: string,
    answers: readonly DecisionCardAnswerInput[],
    deny?: boolean,
  ) => void;
  readonly onReconcile?: (approvalId: string, outcome: 'succeeded' | 'failed') => void;
}

function resolveCardStatus(
  approval: ConversationApprovalItem,
  isUnknownExecution: boolean,
  isFailedExecution: boolean,
): DecisionCardStatus {
  if (isUnknownExecution) return 'uncertain';
  if (isFailedExecution) return 'failed';
  if (approval.status === 'approved') return 'approved';
  if (approval.status === 'rejected') return 'rejected';
  if (approval.status === 'expired') return 'expired';
  return 'pending';
}

export const ApprovalCard: React.FC<ApprovalCardProps> = ({
  approval,
  busy = false,
  error = null,
  onApprove,
  onReject,
  onAnswerDecision,
  onReconcile,
}) => {
  const t = useConversationText();
  const isPending = approval.status === 'pending';
  const surfaceProjection = approval.surfaceProjection;
  const projectionDegraded =
    isPending &&
    (approval.surfaceProjectionDegraded === true || surfaceProjection?.usedNativeButtons === false);

  const isUnknownExecution =
    approval.status === 'approved' &&
    (approval.executionStatus === 'unknown' || approval.executionStatus === 'indeterminate');
  const isFailedExecution =
    approval.status === 'approved' && approval.executionStatus === 'failed';

  const statusLabel = isUnknownExecution
    ? t('conversations.stateLabel.uncertain')
    : isFailedExecution
      ? t('conversations.approvedExecutionFailed')
      : approval.status === 'approved'
        ? t('conversations.approved')
        : approval.status === 'rejected'
          ? t('conversations.rejected')
          : approval.status === 'expired'
            ? t('conversations.expired')
            : t('conversations.pending');

  const executionNotice = isUnknownExecution
    ? t('conversations.stateLabel.uncertain')
    : isFailedExecution
      ? t('conversations.approvedExecutionFailed')
      : null;

  const requesterLabel = approval.requestedByDisplayName ?? t('conversations.authorAgent');
  const approverLabel = approval.requestedToDisplayName ?? undefined;

  // Rejecting an approval that carries questions must still reach the host
  // reject handler whenever one is provided — the question flow keeps its own
  // submit path. Hosts that only speak the decision answer API fall back to
  // denying the decision with an empty answer set.
  const rejectAction = onReject
    ? () => onReject(approval.id)
    : onAnswerDecision
      ? () => onAnswerDecision(approval.id, [], true)
      : undefined;

  return (
    <>
      <span className="sr-only">{requesterLabel}</span>
      <DecisionCard
        id={approval.id}
        title={approval.action}
        description={approval.description}
      approverLabel={approverLabel}
      status={resolveCardStatus(approval, isUnknownExecution, isFailedExecution)}
      statusLabel={statusLabel}
      busy={busy}
      error={error}
      executionNotice={executionNotice}
      executionNoticeTone={isFailedExecution ? 'danger' : 'warning'}
      degradedNotice={projectionDegraded ? t('conversations.approvalProjectionDegraded') : null}
      questions={approval.questions}
      answeredSummary={approval.answers}
      approveLabel={t('conversations.approve')}
      rejectLabel={t('conversations.reject')}
      reconcileConfirmLabel={t('conversations.reconcileConfirmSucceeded')}
      reconcileFailedLabel={t('conversations.reconcileMarkFailed')}
      ariaLabel={t('conversations.approvalAriaLabel', { action: approval.action })}
      testIds={{
        card: `approval-card-${approval.id}`,
        status: `approval-status-${approval.id}`,
        actions: `approval-native-actions-${approval.id}`,
        executionWarning: `approval-execution-warning-${approval.id}`,
        degraded: `approval-projection-degraded-${approval.id}`,
        reconcileSucceeded: `approval-reconcile-succeeded-${approval.id}`,
        reconcileFailed: `approval-reconcile-failed-${approval.id}`,
      }}
      onApprove={() => onApprove(approval.id)}
      onReject={rejectAction}
      onSubmitAnswers={
        onAnswerDecision
          ? (answers) => onAnswerDecision(approval.id, answers, false)
          : undefined
      }
      onReconcile={onReconcile ? (outcome) => onReconcile(approval.id, outcome) : undefined}
    />
    </>
  );
};
