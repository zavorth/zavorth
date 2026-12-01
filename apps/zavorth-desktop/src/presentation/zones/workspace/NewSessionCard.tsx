import React from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconX } from '@tabler/icons-react';

export interface NewSessionCardProps {
  readonly title: string;
  readonly brief: string;
  readonly worktreePath?: string;
  readonly branchName?: string;
  readonly onDoItHere?: () => void;
  readonly onStart?: () => void;
  readonly onClose?: () => void;
}

export const NewSessionCard: React.FC<NewSessionCardProps> = ({
  title,
  brief,
  worktreePath,
  branchName,
  onDoItHere,
  onStart,
  onClose,
}) => {
  const t = useTranslator();
  const hasGitContext = Boolean(branchName || worktreePath);

  return (
    <div className="bg-zv-canvas border border-zv-line rounded-xl p-3.5 my-3 text-left select-none transition-colors" data-testid="new-session-card">
      {/* Top Header */}
      <div className="flex items-center justify-between text-zv-muted text-[11.5px] pb-1">
        <span>{t('workspace.newSession')}</span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-0.5 hover:text-zv-primary rounded transition-colors cursor-pointer"
            title={t('action.dismiss')}
            aria-label={t('action.dismiss')}
          >
            <IconX size={13} />
          </button>
        )}
      </div>

      {/* Title & Brief */}
      <div className="flex flex-col gap-1 py-1">
        <h4 className="text-[13.5px] font-medium text-zv-primary leading-snug">
          {title}
        </h4>
        <p className="text-[12px] leading-relaxed text-zv-secondary">
          {brief}
        </p>
        {hasGitContext && (
          <span className="text-[11px] font-mono text-zv-muted pt-0.5 truncate">
            {[branchName, worktreePath].filter(Boolean).join(' · ')}
          </span>
        )}
      </div>

      {/* Harmonious Action Bar */}
      <div className="flex items-center justify-between pt-2.5 mt-1 border-t border-zv-line">
        <span className="text-[11.5px] text-zv-muted">{t('common.options')}</span>

        <div className="flex items-center gap-2">
          {onDoItHere && (
            <button
              type="button"
              onClick={onDoItHere}
              className="px-2.5 py-1 rounded-md text-zv-secondary hover:text-zv-primary hover:bg-zv-hover text-[12px] transition-colors cursor-pointer"
            >
              {t('workspace.newSession.here')}
            </button>
          )}
          {onStart && (
            <button
              type="button"
              onClick={onStart}
              className="px-3 py-1 rounded-md bg-zv-inverse-surface hover:bg-zv-inverse-surface-hover text-zv-inverse text-[12px] font-medium transition-colors shadow-zv-sm cursor-pointer"
            >
              {t('action.start')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
