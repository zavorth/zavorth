import React, { useState } from 'react';
import {
  IconCheck,
  IconX,
  IconEdit,
  IconClock,
  IconAlertTriangle,
  IconShieldCheck,
} from '@tabler/icons-react';
import { useTranslator } from '../../i18n';
import type { ApprovalRequest, ApprovalRiskLevel } from './types';

export interface ActionApprovalCardProps {
  readonly request: ApprovalRequest;
  readonly onApprove: (id: string) => void;
  readonly onReject: (id: string, reason?: string) => void;
  readonly onDefer?: ((id: string) => void) | undefined;
  readonly onFeedback?: ((id: string, feedback: string) => void) | undefined;
  readonly className?: string | undefined;
}

const RISK_INDICATORS: Record<
  ApprovalRiskLevel,
  { readonly label: string; readonly dotClass: string; readonly textClass: string }
> = {
  low: {
    label: 'Low risk patch',
    dotClass: 'bg-zv-success',
    textClass: 'text-zv-muted',
  },
  medium: {
    label: 'Review required',
    dotClass: 'bg-zv-accent',
    textClass: 'text-zv-secondary',
  },
  high: {
    label: 'High impact operation',
    dotClass: 'bg-zv-warning',
    textClass: 'text-zv-warning',
  },
  critical: {
    label: 'Critical boundary action',
    dotClass: 'bg-zv-danger',
    textClass: 'text-zv-danger',
  },
};

export const ActionApprovalCard: React.FC<ActionApprovalCardProps> = ({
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
  const risk = RISK_INDICATORS[request.riskLevel] || RISK_INDICATORS.medium;
  const isPending = request.status === 'pending';

  const handleSendFeedback = () => {
    if (!feedbackText.trim()) return;
    onFeedback?.(request.id, feedbackText);
    setIsFeedbackOpen(false);
    setFeedbackText('');
  };

  const renderDiffLines = (rawText: string) => {
    return rawText.split('\n').map((line, idx) => {
      let lineStyle = 'text-zv-secondary';
      if (line.startsWith('+') && !line.startsWith('+++')) {
        lineStyle = 'text-zv-success bg-zv-success-soft font-medium px-1 rounded-xs';
      } else if (line.startsWith('-') && !line.startsWith('---')) {
        lineStyle = 'text-zv-danger bg-zv-danger-soft font-medium px-1 rounded-xs';
      } else if (line.startsWith('@@')) {
        lineStyle = 'text-zv-violet font-mono text-[10.5px] opacity-80';
      }

      return (
        <div key={idx} className={`leading-relaxed ${lineStyle}`}>
          {line || ' '}
        </div>
      );
    });
  };

  return (
    <div
      role="region"
      aria-label={t('approval.actionTitle')}
      className={`rounded-2xl border border-zv-line bg-zv-raised/80 backdrop-blur-md p-3.5 my-2.5 text-zv-primary transition-all shadow-zv-sm ${className}`}
    >
      {/* Header: Tool identifier, Title & Subtle Calm Risk Indicator */}
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-zv-overlay border border-zv-line text-zv-secondary">
            {request.toolName}
          </span>
          <h4 className="text-[13px] font-medium text-zv-primary truncate">
            {request.title}
          </h4>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium">
            <span className={`w-1.5 h-1.5 rounded-full ${risk.dotClass}`} />
            <span className={risk.textClass}>{risk.label}</span>
          </div>

          {!isPending && (
            <span className="text-[10.5px] font-mono capitalize px-2 py-0.5 rounded-full bg-zv-sunken text-zv-muted border border-zv-line-subtle">
              {request.status}
            </span>
          )}
        </div>
      </div>

      {/* Blast Radius Context */}
      {request.blastRadius && (
        <div className="text-[11px] text-zv-muted mb-2 flex items-center gap-1.5 font-sans">
          <span className="text-zv-secondary font-medium">{t('approval.scope')}</span>
          <span>{request.blastRadius}</span>
        </div>
      )}

      {/* Code / Command Diff Box */}
      <div className="rounded-xl bg-zv-sunken border border-zv-line p-3 my-2 overflow-x-auto text-[11px] font-mono text-zv-primary select-text">
        {renderDiffLines(request.diff || request.commandOrDetails || '')}
      </div>

      {/* Inline Feedback Textarea (Adjust instructions) */}
      {isFeedbackOpen && (
        <div className="mt-3 mb-2 flex flex-col gap-1.5 p-2.5 rounded-xl bg-zv-overlay border border-zv-line">
          <label htmlFor={`feedback-${request.id}`} className="text-[11px] text-zv-secondary font-medium">
            {t('approval.guidanceLabel')}</label>
          <textarea
            id={`feedback-${request.id}`}
            value={feedbackText}
            onChange={(e) => setFeedbackText(e.target.value)}
            placeholder={t('approval.guidancePlaceholder')}
            className="w-full h-18 p-2 rounded-lg bg-zv-sunken border border-zv-line text-[12px] text-zv-primary placeholder-zv-muted focus:outline-none focus:border-zv-violet resize-none font-sans"
            autoFocus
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
              className="h-7 px-3 rounded-lg bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover text-[11px] font-medium transition-colors disabled:opacity-50 cursor-pointer shadow-zv-sm"
            >
              {t('approval.sendInstructions')}</button>
          </div>
        </div>
      )}

      {/* Action Buttons: Explanatory & Modern */}
      {isPending && !isFeedbackOpen && (
        <div className="flex items-center justify-between pt-2.5 border-t border-zv-line/60 mt-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsFeedbackOpen(true)}
              className="h-7 px-2.5 rounded-lg text-[11px] text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-zv-line transition-all flex items-center gap-1.5 cursor-pointer"
              title={t('approval.sendInstructionsHint')}
            >
              <IconEdit size={12} className="text-zv-muted" />
              <span>{t('approval.adjustInstructions')}</span>
            </button>

            {onDefer && (
              <button
                type="button"
                onClick={() => onDefer(request.id)}
                className="h-7 px-2.5 rounded-lg text-[11px] text-zv-muted hover:text-zv-secondary hover:bg-zv-hover transition-colors flex items-center gap-1.5 cursor-pointer"
                title={t('approval.postponeHint')}
              >
                <IconClock size={12} className="text-zv-muted" />
                <span>{t('approval.postpone')}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onReject(request.id)}
              className="h-7 px-3 rounded-lg text-[11.5px] font-medium text-zv-danger border border-zv-line-danger/40 hover:bg-zv-danger-soft/20 transition-all flex items-center gap-1 cursor-pointer"
              title={t('approval.rejectHint')}
            >
              <IconX size={12} />
              <span>{t('action.deny')}</span>
            </button>
            <button
              type="button"
              onClick={() => onApprove(request.id)}
              className="h-7 px-3.5 rounded-lg text-[11.5px] font-semibold bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover transition-all flex items-center gap-1 shadow-zv-sm cursor-pointer"
              title={t('approval.goImmediateHint')}
            >
              <IconCheck size={12} />
              <span>{t('approval.go')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
