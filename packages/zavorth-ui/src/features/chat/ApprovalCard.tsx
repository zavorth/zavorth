import React, { useState } from 'react';
import { useTranslator } from '../../i18n';
import type { ApprovalRequest, ApprovalRiskLevel } from './types';

export interface ApprovalCardProps {
  readonly request: ApprovalRequest;
  readonly onApprove: (id: string) => void;
  readonly onReject: (id: string, reason?: string) => void;
  readonly onDefer?: (id: string) => void;
  readonly onFeedback?: (id: string, feedback: string) => void;
  readonly className?: string;
}

const RISK_BADGES: Record<ApprovalRiskLevel, { readonly label: string; readonly className: string }> = {
  low: {
    label: 'Low Risk',
    className: 'text-zv-muted border-zv-line-subtle bg-zv-sunken',
  },
  medium: {
    label: 'Medium Risk',
    className: 'text-zv-accent border-zv-line-accent/30 bg-zv-accent-soft/20',
  },
  high: {
    label: 'High Risk',
    className: 'text-zv-warning border-zv-warning/40 bg-zv-warning-soft/20',
  },
  critical: {
    label: 'Critical Risk',
    className: 'text-zv-danger border-zv-danger/50 bg-zv-danger-soft/30',
  },
};

export const ApprovalCard: React.FC<ApprovalCardProps> = ({
  request,
  onApprove,
  onReject,
  onDefer,
  onFeedback,
  className = '',
}) => {
  const t = useTranslator();
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const risk = RISK_BADGES[request.riskLevel] || RISK_BADGES.medium;

  const isPending = request.status === 'pending';

  const handleSendFeedback = () => {
    if (!feedbackText.trim()) return;
    onFeedback?.(request.id, feedbackText);
    setIsFeedbackOpen(false);
    setFeedbackText('');
  };

  return (
    <div
      role="region"
      aria-label={t('approval.actionTitle')}
      className={`rounded-xl border border-zv-line-subtle bg-zv-overlay p-3.5 my-2.5 text-zv-primary transition-all shadow-zv-sm ${className}`}
    >
      {/* Header: Tool, Title & Risk Badge */}
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-zv-sunken border border-zv-line-subtle text-zv-secondary">
            {request.toolName}
          </span>
          <h4 className="text-[13px] font-medium text-zv-primary truncate">
            {request.title}
          </h4>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full border ${risk.className}`}
          >
            {risk.label}
          </span>
          {!isPending && (
            <span className="text-[11px] font-mono capitalize px-2 py-0.5 rounded bg-zv-sunken text-zv-muted">
              {request.status}
            </span>
          )}
        </div>
      </div>

      {/* Blast Radius & Context Note */}
      {request.blastRadius && (
        <div className="text-[11.5px] text-zv-muted mb-2 flex items-center gap-1.5">
          <span className="font-medium text-zv-secondary">{t('approval.blastRadius')}</span>
          <span>{request.blastRadius}</span>
        </div>
      )}

      {/* Command / Diff Preview */}
      <div className="rounded-lg bg-zv-code border border-zv-line-subtle p-2.5 my-2 overflow-x-auto text-[11.5px] font-mono text-zv-primary">
        <pre className="whitespace-pre-wrap break-all leading-relaxed">
          {request.diff || request.commandOrDetails}
        </pre>
      </div>

      {/* Inline Feedback Textarea (when expanded) */}
      {isFeedbackOpen && (
        <div className="mt-2.5 mb-2 flex flex-col gap-1.5">
          <label htmlFor={`feedback-${request.id}`} className="text-[11px] text-zv-secondary font-medium">
            {t('approval.feedbackLabel')}</label>
          <textarea
            id={`feedback-${request.id}`}
            value={feedbackText}
            onChange={(e) => setFeedbackText(e.target.value)}
            placeholder={t('approval.feedbackPlaceholder')}
            className="w-full h-16 p-2 rounded-lg bg-zv-sunken border border-zv-line-subtle text-[12px] text-zv-primary placeholder-zv-muted focus:outline-none focus:border-zv-line-accent resize-none font-sans"
          />
          <div className="flex items-center justify-end gap-2 mt-1">
            <button
              type="button"
              onClick={() => setIsFeedbackOpen(false)}
              className="h-7 px-2.5 rounded text-[11px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            >
              {t('action.cancel')}</button>
            <button
              type="button"
              disabled={!feedbackText.trim()}
              onClick={handleSendFeedback}
              className="h-7 px-3 rounded bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover text-[11px] font-medium transition-colors disabled:opacity-50 cursor-pointer"
            >
              {t('approval.sendInstructions')}</button>
          </div>
        </div>
      )}

      {/* Action Buttons (Calm 28px Buttons) */}
      {isPending && !isFeedbackOpen && (
        <div className="flex items-center justify-between pt-2 border-t border-zv-line-subtle mt-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsFeedbackOpen(true)}
              className="h-7 px-2.5 rounded text-[11.5px] text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-zv-line-subtle transition-colors cursor-pointer"
              title={t('approval.sendFeedbackHint')}
            >
              {t('approval.feedbackButton')}</button>
            {onDefer && (
              <button
                type="button"
                onClick={() => onDefer(request.id)}
                className="h-7 px-2.5 rounded text-[11.5px] text-zv-muted hover:text-zv-secondary hover:bg-zv-hover transition-colors cursor-pointer"
                title={t('approval.deferHint')}
              >
                {t('approval.defer')}</button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onReject(request.id)}
              className="h-7 px-3 rounded text-[11.5px] font-medium text-zv-danger border border-zv-line-danger/30 hover:bg-zv-danger-soft/20 transition-colors cursor-pointer"
              title={t('approval.rejectHint')}
            >
              {t('action.deny')}</button>
            <button
              type="button"
              onClick={() => onApprove(request.id)}
              className="h-7 px-4 rounded text-[11.5px] font-semibold bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover transition-colors shadow-zv-sm cursor-pointer"
              title={t('approval.goHint')}
            >
              {t('approval.go')}</button>
          </div>
        </div>
      )}
    </div>
  );
};
