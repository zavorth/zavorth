import React from 'react';
import {
  DecisionCard,
  isLegacyBinaryApprovalDecision,
  useTranslator,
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
  readonly onReject: (approvalId: string) => void;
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
  if (approval.decisionState === 'answered') return 'answered';
  if (approval.decisionState === 'executing') return 'executing';
  if (approval.decisionState === 'completed') return 'completed';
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
  const uiT = useTranslator();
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
  const isLegacyBinaryApproval = isLegacyBinaryApprovalDecision(approval);
  const hasStructuredQuestions = Boolean(approval.questions?.length) && !isLegacyBinaryApproval;
  const usesLegacyApprovalActions = !hasStructuredQuestions;
  const structuredAnswersUnavailable = isPending && hasStructuredQuestions && !onAnswerDecision;

  const action = approval.action.trim();
  const hasInternalActionIdentifier =
    /^[A-Za-z][A-Za-z0-9_-]*$/.test(action) ||
    /^[a-z][a-z0-9]*(?:[._][a-z0-9]+)+(?:\s*:\s*.*)?$/.test(action);
  const title = hasInternalActionIdentifier ? uiT('approval.title') : approval.action;

  const statusLabel = isUnknownExecution
    ? t('conversations.executionUnknown')
    : isFailedExecution
      ? t('conversations.executionFailed')
      : approval.decisionState === 'answered'
        ? uiT('room.routing.answered')
        : approval.decisionState === 'executing'
          ? uiT('status.working')
          : approval.decisionState === 'completed'
            ? uiT('status.done')
            : approval.status === 'approved'
              ? t('conversations.approved')
              : approval.status === 'rejected'
                ? t('conversations.rejected')
                : approval.status === 'expired'
                  ? t('conversations.expired')
                  : t('conversations.pending');

  const executionNotice = usesLegacyApprovalActions && isUnknownExecution
    ? t('conversations.stateLabel.uncertain')
    : usesLegacyApprovalActions && isFailedExecution
      ? t('conversations.approvedExecutionFailed')
      : null;

  const requesterLabel = approval.requestedByDisplayName ?? t('conversations.authorAgent');
  const approverLabel = approval.requestedToDisplayName ?? t('conversations.authorHuman');

  return (
    <DecisionCard
      id={approval.id}
      title={title}
      description={approval.description}
      requesterLabel={requesterLabel}
      approverLabel={approverLabel}
      status={resolveCardStatus(approval, isUnknownExecution, isFailedExecution)}
      statusLabel={statusLabel}
      purpose={approval.purpose}
      busy={busy}
      error={error}
      executionNotice={executionNotice}
      executionNoticeTone={isFailedExecution ? 'danger' : 'warning'}
      degradedNotice={[
        projectionDegraded ? t('conversations.approvalProjectionDegraded') : null,
        structuredAnswersUnavailable ? t('conversations.structuredAnswerUnavailable') : null,
      ].filter(Boolean).join(' ') || null}
      questions={approval.questions}
      answeredSummary={approval.answers}
      approveLabel={t('conversations.approve')}
      rejectLabel={t('conversations.reject')}
      reconcileConfirmLabel={t('conversations.reconcileConfirmSucceeded')}
      reconcileFailedLabel={t('conversations.reconcileMarkFailed')}
      ariaLabel={hasInternalActionIdentifier
        ? title
        : t('conversations.approvalAriaLabel', { action: title })}
      testIds={{
        card: `approval-card-${approval.id}`,
        status: `approval-status-${approval.id}`,
        actions: `approval-native-actions-${approval.id}`,
        executionWarning: `approval-execution-warning-${approval.id}`,
        degraded: `approval-projection-degraded-${approval.id}`,
        reconcileSucceeded: `approval-reconcile-succeeded-${approval.id}`,
        reconcileFailed: `approval-reconcile-failed-${approval.id}`,
      }}
      onApprove={usesLegacyApprovalActions ? () => onApprove(approval.id) : undefined}
      onReject={
        usesLegacyApprovalActions
          ? () => onReject(approval.id)
          : onAnswerDecision
            ? () => onAnswerDecision(approval.id, [], true)
            : undefined
      }
      onSubmitAnswers={
        hasStructuredQuestions && onAnswerDecision
          ? (answers) => onAnswerDecision(approval.id, answers, false)
          : undefined
      }
      onReconcile={onReconcile ? (outcome) => onReconcile(approval.id, outcome) : undefined}
      onRetry={usesLegacyApprovalActions ? () => onApprove(approval.id) : undefined}
    />
  );
};
