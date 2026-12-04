import React from 'react';
import {
  DecisionCard,
  hasCustomDecisionQuestions,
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
      ? t(RISK_LABEL_KEYS[request.riskLevel] as Parameters<typeof t>[0])
      : request.status === 'approved'
        ? t('conversations.approved')
        : request.status === 'rejected'
          ? t('conversations.rejected')
          : t('approval.postpone');

  // Requests that carry custom questions can only be answered, never silently
  // approved: without `onAnswer`/`onFeedback` the submit action is unavailable
  // and the approve action is withheld instead of falling back to `onApprove`.
  const customQuestions = hasCustomDecisionQuestions(request.questions);
  const canSubmitAnswers = Boolean(onAnswer) || Boolean(onFeedback);
  const approveAction = customQuestions && !canSubmitAnswers ? undefined : () => onApprove(request.id);

  return (
    <DecisionCard
      id={request.id}
      title={request.title}
      description={request.description}
      badgeText={request.toolName || undefined}
      scopeLabel={request.blastRadius || undefined}
      codeBlock={request.diff || request.commandOrDetails || undefined}
      status={mappedStatus}
      statusLabel={statusLabel}
      questions={request.questions}
      answeredSummary={request.answers}
      ariaLabel={t('approval.actionTitle')}
      approveLabel={t('conversations.approve')}
      rejectLabel={t('conversations.reject')}
      deferLabel={t('approval.postpone')}
      feedbackLabel={t('approval.adjustInstructions')}
      feedbackPlaceholder={t('approval.guidancePlaceholder')}
      feedbackGuidanceLabel={t('approval.guidanceLabel')}
      approveHint={t('approval.goImmediateHint')}
      rejectHint={t('approval.rejectHint')}
      deferHint={t('approval.postponeHint')}
      feedbackHint={t('approval.sendInstructionsHint')}
      {...(approveAction ? { onApprove: approveAction } : {})}
      onReject={() => onReject(request.id)}
      onDefer={onDefer ? () => onDefer(request.id) : undefined}
      onFeedback={onFeedback ? (feedback) => onFeedback(request.id, feedback) : undefined}
      onSubmitAnswers={
        onAnswer
          ? (answers) => onAnswer(request.id, answers)
          : customQuestions
            ? onFeedback
              ? (answers) => {
                  const summary = answers
                    .map((a) => [...a.selectedOptionIds, ...(a.writeInText ? [a.writeInText] : [])].join(' — '))
                    .join('; ');
                  if (summary) {
                    onFeedback(request.id, summary);
                  }
                }
              : undefined
            : undefined
      }
      className={`my-2.5 ${className}`}
    />
  );
};
