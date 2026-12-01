import React, { useState } from 'react';
import {
  IconShieldCheck,
  IconCheck,
  IconX,
  IconCornerDownLeft,
  IconLock,
  IconKey,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';

export interface ApprovalDockProps {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly command?: string;
  readonly toolName?: string;
  readonly riskLevel?: 'low' | 'medium' | 'high' | 'critical';
  readonly onAllow: () => void;
  readonly onDeny: () => void;
  readonly onDenyAndSteer: (correction: string) => void;
}

export const ApprovalDock: React.FC<ApprovalDockProps> = ({
  id,
  title,
  description,
  command,
  toolName,
  riskLevel = 'medium',
  onAllow,
  onDeny,
  onDenyAndSteer,
}) => {
  const t = useTranslator();
  const [isSteering, setIsSteering] = useState(false);
  const [steerText, setSteerText] = useState('');

  const handleSendSteer = () => {
    const trimmed = steerText.trim();
    if (!trimmed) return;
    onDenyAndSteer(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSendSteer();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsSteering(false);
    }
  };

  const displaySnippet = command || description || '';

  return (
    <div
      role="alertdialog"
      aria-label={title}
      data-testid="approval-dock"
      data-request-id={id}
      className="modal-surface border border-zv-line rounded-2xl p-3 shadow-zv-xl animate-in fade-in duration-150 flex flex-col gap-2.5 select-none"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <IconShieldCheck size={16} className="text-zv-primary shrink-0" />
          <span className="font-medium text-[13px] text-zv-primary truncate">
            {title || (toolName ? `Approve ${toolName}` : 'Execution Approval')}
          </span>
        </div>
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider shrink-0 ${
            riskLevel === 'critical'
              ? 'bg-zv-danger-solid text-zv-danger-contrast'
              : riskLevel === 'high'
                ? 'bg-zv-warning-soft text-zv-warning border border-zv-line-warning/40'
                : 'bg-zv-raised text-zv-secondary border border-zv-line'
          }`}
        >
          {riskLevel}
        </span>
      </div>

      {displaySnippet && (
        <div className="p-2 rounded-lg bg-zv-canvas border border-zv-line font-mono text-[11px] text-zv-secondary max-h-[80px] overflow-y-auto custom-scrollbar select-text">
          <code>{displaySnippet}</code>
        </div>
      )}

      {isSteering ? (
        <div className="flex items-center gap-1.5 pt-0.5 animate-in fade-in duration-100">
          <input
            type="text"
            data-testid="approval-steer-input"
            value={steerText}
            onChange={(e) => setSteerText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('composer.approval.denyAndSteer')}
            autoFocus
            className="flex-1 min-w-0 w-full bg-zv-canvas border border-zv-line focus:border-zv-line-accent rounded-lg px-2.5 py-1.5 text-[12px] text-zv-primary placeholder-zv-muted outline-none"
          />

          <button
            type="button"
            data-testid="approval-steer-send-btn"
            disabled={!steerText.trim()}
            onClick={handleSendSteer}
            aria-label={t('composer.approval.sendCorrection')}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer shrink-0"
          >
            <IconCornerDownLeft size={13} />
            <span>{t('composer.approval.sendCorrection')}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsSteering(false)}
            aria-label={t('action.cancel')}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
          >
            <IconX size={13} />
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between flex-wrap gap-2 pt-0.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="approval-allow-btn"
              onClick={onAllow}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover shadow-zv-sm transition-all cursor-pointer"
            >
              <IconCheck size={13} />
              <span>{t('composer.approval.allow')}</span>
            </button>

            <button
              type="button"
              data-testid="approval-deny-btn"
              onClick={onDeny}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-zv-raised text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-all cursor-pointer border border-zv-line"
            >
              <IconX size={13} />
              <span>{t('composer.approval.deny')}</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="approval-deny-steer-btn"
            onClick={() => setIsSteering(true)}
            className="flex items-center gap-1 text-[11.5px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
          >
            <span>{t('composer.approval.denyAndSteer')}</span>
            <IconCornerDownLeft size={12} />
          </button>
        </div>
      )}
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
      className="modal-surface border border-zv-line rounded-2xl p-3 shadow-zv-xl animate-in fade-in duration-150 flex flex-col gap-2 select-none"
    >
      <div className="flex items-center gap-2">
        {isSudo ? <IconLock size={15} /> : <IconKey size={15} />}
        <span className="font-medium text-[12.5px] text-zv-primary">
          {keyName ? `${keyName}` : promptText || (isSudo ? 'Sudo Authorization' : 'Secret Required')}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="password"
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
          className="flex-1 bg-zv-canvas border border-zv-line focus:border-zv-line-accent rounded-lg px-2.5 py-1.5 text-[12px] text-zv-primary placeholder-zv-muted outline-none"
        />

        <button
          type="submit"
          data-testid={`${kind}-submit-btn`}
          disabled={!value}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
        >
          <IconCheck size={13} />
          <span>{t('action.save')}</span>
        </button>

        <button
          type="button"
          data-testid={`${kind}-cancel-btn`}
          onClick={onCancel}
          aria-label={t('action.cancel')}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          <IconX size={13} />
        </button>
      </div>
    </form>
  );
};
