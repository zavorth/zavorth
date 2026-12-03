import React from 'react';
import {
  DecisionCard,
  isLegacyBinaryApprovalDecision,
  type DecisionCardAnswerInput,
  type DecisionCardStatus,
} from '../decision/DecisionCard';
import { useTranslator } from '../../i18n';
import type { ApprovalRequest, ApprovalRiskLevel } from './types';

export interface ActionApprovalCardProps {
  readonly request: ApprovalRequest;
  readonly onApprove: (id: string) => void;
  readonly onReject: (id: string, reason?: string) => void;
  readonly onDefer?: ((id: string) => void) | undefined;
  readonly onFeedback?: ((id: string, feedback: string) => void) | undefined;
  readonly onAnswer?: ((id: string, answers: readonly DecisionCardAnswerInput[]) => void) | undefined;
  readonly className?: string | undefined;
}

const RISK_LABEL_KEYS: Record<ApprovalRiskLevel, string> = {
  low: 'approval.riskLabel.low',
  medium: 'approval.riskLabel.medium',
  high: 'approval.riskLabel.high',
  critical: 'approval.riskLabel.critical',
};

function mapRequestStatus(status: ApprovalRequest['status']): DecisionCardStatus {
  if (status === 'approved') return 'approved';
  if (status === 'rejected') return 'rejected';
  if (status === 'deferred') return 'cancelled';
  return 'pending';
}

export const ActionApprovalCard: React.FC<ActionApprovalCardProps> = ({
  request,
  onApprove,
  onReject,
  onDefer,
  onFeedback,
  onAnswer,
  className = '',
}) => {
  const t = useTranslator();
  const mappedStatus = mapRequestStatus(request.status);
  const statusLabel =
    request.status === 'pending'
      ? t('conversations.pending')
      : request.status === 'approved'
        ? t('conversations.approved')
        : request.status === 'rejected'
          ? t('conversations.rejected')
          : t('approval.postpone');
  const riskLabel = t(RISK_LABEL_KEYS[request.riskLevel] as Parameters<typeof t>[0]);
  const badgeText = [request.toolName, riskLabel].filter(Boolean).join(' · ');
  const hasStructuredQuestions = Boolean(request.questions?.length)
    && !isLegacyBinaryApprovalDecision({ purpose: request.purpose, questions: request.questions });

  return (
    <DecisionCard
      id={request.id}
      title={request.title}
      description={request.description}
      badgeText={badgeText || undefined}
      scopeLabel={request.blastRadius || undefined}
      codeBlock={request.diff || request.commandOrDetails || undefined}
      status={mappedStatus}
      statusLabel={statusLabel}
      purpose={request.purpose}
      questions={request.questions}
      answeredSummary={request.answers}
      degradedNotice={
        hasStructuredQuestions && !onAnswer
          ? t('conversations.structuredAnswerUnavailable')
          : null
      }
      ariaLabel={t('conversations.approvalAriaLabel', { action: request.title })}
      approveLabel={t('action.approve')}
      rejectLabel={t('conversations.reject')}
      deferLabel={t('approval.postpone')}
      feedbackLabel={t('approval.adjustInstructions')}
      feedbackPlaceholder={t('approval.guidancePlaceholder')}
      feedbackGuidanceLabel={t('approval.guidanceLabel')}
      approveHint={t('approval.goImmediateHint')}
      rejectHint={t('approval.rejectHint')}
      deferHint={t('approval.postponeHint')}
      feedbackHint={t('approval.sendInstructionsHint')}
      onApprove={() => onApprove(request.id)}
      onReject={() => onReject(request.id)}
      onDefer={onDefer ? () => onDefer(request.id) : undefined}
      onFeedback={onFeedback ? (feedback) => onFeedback(request.id, feedback) : undefined}
      onSubmitAnswers={onAnswer ? (answers) => onAnswer(request.id, answers) : undefined}
      className={`my-2.5 ${className}`}
    />
  );
};
