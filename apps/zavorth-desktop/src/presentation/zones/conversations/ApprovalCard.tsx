import React, { useEffect, useRef } from 'react';
import { localeDirection, useLocale } from '@zavorth/ui';
import type { ConversationApprovalItem } from '@/core/approval/ConversationApprovalContract';
import { useConversationText } from './conversationsI18n';

export interface ApprovalCardProps {
  readonly approval: ConversationApprovalItem;
  readonly busy?: boolean;
  readonly error?: string | null;
  readonly onApprove: (approvalId: string) => void;
  readonly onReject: (approvalId: string) => void;
  readonly onReconcile?: (approvalId: string, outcome: 'succeeded' | 'failed') => void;
}

export const ApprovalCard: React.FC<ApprovalCardProps> = ({
  approval,
  busy = false,
  error = null,
  onApprove,
  onReject,
  onReconcile,
}) => {
  const t = useConversationText();
  const locale = useLocale();
  const isPending = approval.status === 'pending';
  const cardRef = useRef<HTMLElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const wasPendingRef = useRef(isPending);
  const restoreDecisionFocusRef = useRef(false);
  const surfaceProjection = approval.surfaceProjection;
  const projectionDegraded = isPending && (
    approval.surfaceProjectionDegraded === true || surfaceProjection?.usedNativeButtons === false
  );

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

  const executionMessage = isUnknownExecution
    ? t('conversations.stateLabel.uncertain')
    : isFailedExecution
      ? t('conversations.approvedExecutionFailed')
      : null;
  const requesterLabel = approval.requestedByDisplayName ?? t('conversations.authorAgent');
  const approverLabel = approval.requestedToDisplayName ?? t('conversations.authorHuman');

  useEffect(() => {
    if (wasPendingRef.current && !isPending && restoreDecisionFocusRef.current) {
      statusRef.current?.focus();
      restoreDecisionFocusRef.current = false;
    }
    wasPendingRef.current = isPending;
  }, [isPending]);

  const runDecision = (decide: (approvalId: string) => void): void => {
    restoreDecisionFocusRef.current = cardRef.current?.contains(document.activeElement) === true;
    decide(approval.id);
  };

  return (
    <section
      ref={cardRef}
      dir={localeDirection(locale)}
      aria-label={t('conversations.approvalAriaLabel', { action: approval.action })}
      data-testid={`approval-card-${approval.id}`}
      className="rounded-lg border border-amber-500/30 bg-zinc-900/90 p-3 text-xs text-zinc-100"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-amber-200">{approval.action}</span>
        <span
          ref={statusRef}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          tabIndex={-1}
          data-testid={`approval-status-${approval.id}`}
          className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300"
        >
          {statusLabel}
        </span>
      </div>
      <div className="mt-1 text-zinc-400">
        <div>{requesterLabel} → {approverLabel}</div>
        <div className="mt-0.5 text-[10px] text-zinc-500">
          {approval.requestedBy} → {approval.requestedTo}
        </div>
      </div>
      {executionMessage ? (
        <div
          role="status"
          data-testid={`approval-execution-warning-${approval.id}`}
          className="mt-2 rounded bg-amber-500/15 px-2 py-1 text-amber-200"
        >
          {executionMessage}
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="mt-2 text-rose-400">
          {t('conversations.errorPrefix')} {error}
        </div>
      ) : null}
      {projectionDegraded ? (
        <div
          role="status"
          data-testid={`approval-projection-degraded-${approval.id}`}
          className="mt-2 rounded bg-zinc-800/80 px-2 py-1 text-zinc-300"
        >
          {t('conversations.approvalProjectionDegraded')}
        </div>
      ) : null}
      {isPending ? (
        <div
          data-testid={`approval-native-actions-${approval.id}`}
          className="mt-2 flex items-center gap-2"
        >
          <button
            type="button"
            disabled={busy}
            onClick={() => runDecision(onApprove)}
            className="rounded bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {t('conversations.approve')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => runDecision(onReject)}
            className="rounded bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-500 disabled:opacity-50"
          >
            {t('conversations.reject')}
          </button>
        </div>
      ) : null}
      {isUnknownExecution && onReconcile ? (
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            data-testid={`approval-reconcile-succeeded-${approval.id}`}
            onClick={() => onReconcile(approval.id, 'succeeded')}
            className="rounded bg-emerald-700 px-2.5 py-1 font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
          >
            {t('conversations.reconcileConfirmSucceeded')}
          </button>
          <button
            type="button"
            disabled={busy}
            data-testid={`approval-reconcile-failed-${approval.id}`}
            onClick={() => onReconcile(approval.id, 'failed')}
            className="rounded bg-amber-700 px-2.5 py-1 font-medium text-white hover:bg-amber-600 disabled:opacity-50"
          >
            {t('conversations.reconcileMarkFailed')}
          </button>
        </div>
      ) : null}
    </section>
  );
};
