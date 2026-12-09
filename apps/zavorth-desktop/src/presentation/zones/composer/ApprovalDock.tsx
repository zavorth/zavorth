import React, { useMemo, useState } from 'react';
import { IconCheck, IconEye, IconEyeOff, IconKey, IconLock, IconX } from '@tabler/icons-react';
import type { ApprovalScope } from '@zavorth/gateway-client-core';
import {
  DecisionCard,
  type DecisionCardAnswerInput,
  type DecisionCardQuestion,
  type DecisionCardScopeOption,
  useTranslator,
} from '@zavorth/ui';

export interface ApprovalDockProps {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly command?: string;
  readonly toolName?: string;
  readonly riskLevel?: 'low' | 'medium' | 'high' | 'critical';
  readonly scopeOptions?: readonly ApprovalScope[];
  readonly defaultScope?: ApprovalScope;
  readonly questions?: readonly DecisionCardQuestion[];
  readonly allowDefer?: boolean;
  readonly queuePosition?: number;
  readonly queueCount?: number;
  readonly onAllow: (scope?: ApprovalScope) => void;
  readonly onDeny: () => void;
  readonly onDenyAndSteer: (correction: string) => void;
  readonly onSubmitAnswers?: (answers: readonly DecisionCardAnswerInput[]) => void;
  readonly onDefer?: () => void;
}

const RISK_LABEL_KEYS: Record<NonNullable<ApprovalDockProps['riskLevel']>, string> = {
  low: 'approval.riskLabel.low',
  medium: 'approval.riskLabel.medium',
  high: 'approval.riskLabel.high',
  critical: 'approval.riskLabel.critical',
};

const SCOPE_LABELS: Record<ApprovalScope, string> = {
  once: 'Once',
  session: 'This session',
  duration: 'Timed',
  always: 'Always',
};

export const ApprovalDock: React.FC<ApprovalDockProps> = ({
  id,
  title,
  description,
  command,
  toolName,
  riskLevel = 'medium',
  scopeOptions,
  defaultScope = 'once',
  questions,
  allowDefer = false,
  queuePosition,
  queueCount,
  onAllow,
  onDeny,
  onDenyAndSteer,
  onSubmitAnswers,
  onDefer,
}) => {
  const t = useTranslator();
  const [selectedScope, setSelectedScope] = useState<ApprovalScope>(defaultScope);

  const mappedScopeOptions = useMemo<readonly DecisionCardScopeOption[] | undefined>(() => {
    if (!scopeOptions || scopeOptions.length <= 1) return undefined;
    return scopeOptions.map((scope) => ({
      id: scope,
      label: SCOPE_LABELS[scope] ?? scope,
    }));
  }, [scopeOptions]);

  const statusLabel = t(RISK_LABEL_KEYS[riskLevel] as Parameters<typeof t>[0]);
  const codeBlock = command && command !== description ? command : undefined;

  return (
    <div data-testid="approval-dock" data-request-id={id}>
      <DecisionCard
        id={id}
        title={title || (toolName ? `Approve ${toolName}` : t('approval.actionTitle'))}
        description={description && description !== command ? description : undefined}
        badgeText={toolName || undefined}
        codeBlock={codeBlock ?? (command || undefined)}
        riskLevel={riskLevel}
        scopeOptions={mappedScopeOptions}
        selectedScope={selectedScope}
        onScopeChange={(next) => setSelectedScope(next as ApprovalScope)}
        status="pending"
        statusLabel={statusLabel}
        questions={questions}
        ariaLabel={title || t('approval.actionTitle')}
        approveLabel={t('composer.approval.allow')}
        rejectLabel={t('composer.approval.deny')}
        deferLabel={t('approval.postpone')}
        feedbackLabel={t('approval.adjustInstructions')}
        feedbackPlaceholder={t('approval.guidancePlaceholder')}
        feedbackGuidanceLabel={t('approval.guidanceLabel')}
        approveHint={t('approval.goImmediateHint')}
        rejectHint={t('approval.rejectHint')}
        deferHint={t('approval.postponeHint')}
        feedbackHint={t('approval.sendInstructionsHint')}
        testIds={{ card: `approval-card-${id}` }}
        collapsible
        queuePosition={queuePosition}
        queueCount={queueCount}
        onApprove={() => onAllow(selectedScope)}
        onReject={onDeny}
        onDefer={allowDefer && onDefer ? onDefer : undefined}
        onFeedback={(correction) => onDenyAndSteer(correction)}
        onSubmitAnswers={
          onSubmitAnswers
            ? (answers) => onSubmitAnswers(answers)
            : (answers) => {
                const summary = answers
                  .map((a) => [...a.selectedOptionIds, ...(a.writeInText ? [a.writeInText] : [])].join(' — '))
                  .filter(Boolean)
                  .join('; ');
                if (summary) {
                  onDenyAndSteer(summary);
                } else {
                  onAllow(selectedScope);
                }
              }
        }
      />
    </div>
  );
};

export interface ValueRequestDockProps {
  readonly id: string;
  readonly kind: 'sudo' | 'secret';
  readonly promptText?: string;
  readonly keyName?: string;
  readonly onSubmit: (value: string) => void;
  readonly onCancel: () => void;
}

export const ValueRequestDock: React.FC<ValueRequestDockProps> = ({
  id,
  kind,
  promptText,
  keyName,
  onSubmit,
  onCancel,
}) => {
  const t = useTranslator();
  const [value, setValue] = useState('');
  const [revealed, setRevealed] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value) return;
    onSubmit(value);
  };

  const isSudo = kind === 'sudo';
  const placeholder = isSudo
    ? t('composer.sudo.passwordPlaceholder')
    : t('composer.secret.valuePlaceholder');

  return (
    <form
      role="form"
      data-testid={`${kind}-dock`}
      data-request-id={id}
      onSubmit={handleSubmit}
      className="rounded-2xl border border-zv-line-subtle bg-zv-raised/85 backdrop-blur-md p-3.5 shadow-zv-sm motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150 flex flex-col gap-2.5 select-none"
    >
      <div className="flex items-center gap-2">
        {isSudo ? <IconLock size={15} className="text-zv-secondary" /> : <IconKey size={15} className="text-zv-secondary" />}
        <span className="font-medium text-[13px] text-zv-primary">
          {keyName ? `${keyName}` : promptText || (isSudo ? 'Sudo Authorization' : 'Secret Required')}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1 flex items-center">
          <input
            type={revealed ? 'text' : 'password'}
            data-testid={`${kind}-input`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onCancel();
              }
            }}
            placeholder={placeholder}
            autoFocus
            className="w-full bg-zv-sunken/85 border border-zv-line-subtle focus:border-zv-line-strong rounded-xl pl-3 pr-9 py-1.5 text-[12.5px] text-zv-primary placeholder-zv-muted outline-none transition-colors"
          />
          <button
            type="button"
            data-testid={`${kind}-toggle-visibility`}
            onClick={() => setRevealed((prev) => !prev)}
            aria-label={revealed ? t('action.hide') : t('action.show')}
            className="absolute right-2 p-1 text-zv-muted hover:text-zv-primary rounded-md transition-colors cursor-pointer"
          >
            {revealed ? <IconEyeOff size={13} /> : <IconEye size={13} />}
          </button>
        </div>

        <button
          type="submit"
          data-testid={`${kind}-submit-btn`}
          disabled={!value}
          className="inline-flex h-8 items-center gap-1.5 px-3 rounded-xl text-[12px] font-medium bg-zv-inverse-surface text-zv-inverse hover:bg-zv-inverse-surface-hover disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
        >
          <IconCheck size={13} />
          <span>{t('action.save')}</span>
        </button>

        <button
          type="button"
          data-testid={`${kind}-cancel-btn`}
          onClick={onCancel}
          aria-label={t('action.cancel')}
          className="w-8 h-8 rounded-xl flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          <IconX size={13} />
        </button>
      </div>
    </form>
  );
};
