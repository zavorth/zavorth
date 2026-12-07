import React, { useState } from 'react';
import { IconCheck, IconHandStop, IconRobot, IconUser } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { getActiveBotScreenConnection } from '@/core/screen/botScreenConnection';
import { openRightPaneTab } from '@/core/workspace/workspaceLayoutStorage';

export type TakeoverControlState = 'agent' | 'human' | 'viewer';
export type HelpRequestOutcome = 'pending' | 'handed-back' | 'dismissed';

export interface HelpRequestCardProps {
  readonly id: string;
  readonly reason: string;
  readonly targetUrl?: string;
  readonly initialOutcome?: HelpRequestOutcome;
  readonly onTakeOver?: (id: string) => void;
  readonly onHandBack?: (id: string) => void;
  readonly onDismiss?: (id: string) => void;
}

/**
 * Inline chat takeover card for agent help requests.
 * Shows live control holder (Agent / You / Viewer) and collapses to a 1-line summary once resolved.
 */
export const HelpRequestCard: React.FC<HelpRequestCardProps> = ({
  id,
  reason,
  targetUrl,
  initialOutcome = 'pending',
  onTakeOver,
  onHandBack,
  onDismiss,
}) => {
  const t = useTranslator();
  const [control, setControl] = useState<TakeoverControlState>('agent');
  const [outcome, setOutcome] = useState<HelpRequestOutcome>(initialOutcome);

  if (outcome !== 'pending') {
    return (
      <div
        data-testid={`help-request-folded-${id}`}
        className="inline-flex items-center gap-2 rounded-lg border border-zv-line-subtle bg-zv-sunken/70 px-3 py-1.5 text-[11px] text-zv-muted"
      >
        <IconCheck size={12} className="text-zv-success shrink-0" />
        <span>
          {outcome === 'handed-back'
            ? t('computer.takeover.foldedHandedBack')
            : t('computer.takeover.foldedDismissed')}
        </span>
      </div>
    );
  }

  return (
    <div
      data-testid={`help-request-card-${id}`}
      className="rounded-xl border border-zv-line-accent bg-zv-surface p-3 shadow-zv-md space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-zv-primary">
          <IconHandStop size={15} className="text-zv-accent shrink-0" />
          <span>{t('computer.takeover.title')}</span>
        </div>

        <span
          data-testid={`help-request-holder-${id}`}
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
            control === 'human'
              ? 'bg-zv-accent-soft text-zv-accent'
              : 'bg-zv-sunken text-zv-muted'
          }`}
        >
          {control === 'human' ? <IconUser size={11} /> : <IconRobot size={11} />}
          <span>
            {control === 'human'
              ? t('computer.takeover.holderYou')
              : t('computer.takeover.holderAgent')}
          </span>
        </span>
      </div>

      <p className="text-xs text-zv-secondary leading-relaxed">{reason}</p>
      {targetUrl && (
        <div className="truncate rounded-md bg-zv-sunken px-2 py-1 font-mono text-[10.5px] text-zv-muted">
          {targetUrl}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        {control !== 'human' ? (
          <>
            <button
              type="button"
              onClick={() => {
                setOutcome('dismissed');
                onDismiss?.(id);
              }}
              className="rounded-lg border border-zv-line px-2.5 py-1 text-[11px] font-medium text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
            >
              {t('action.cancel')}
            </button>
            <button
              type="button"
              data-testid={`help-request-takeover-btn-${id}`}
              onClick={() => {
                setControl('human');
                openRightPaneTab('screen');
                void getActiveBotScreenConnection()?.takeOver(reason);
                onTakeOver?.(id);
              }}
              className="rounded-lg bg-zv-accent-solid px-3 py-1 text-[11px] font-medium text-zv-accent-contrast hover:opacity-90 cursor-pointer"
            >
              {t('computer.takeover.takeControl')}
            </button>
          </>
        ) : (
          <button
            type="button"
            data-testid={`help-request-handback-btn-${id}`}
            onClick={() => {
              setControl('agent');
              setOutcome('handed-back');
              void getActiveBotScreenConnection()?.handBack();
              onHandBack?.(id);
            }}
            className="rounded-lg bg-zv-accent-solid px-3 py-1 text-[11px] font-medium text-zv-accent-contrast hover:opacity-90 cursor-pointer"
          >
            {t('computer.takeover.handBack')}
          </button>
        )}
      </div>
    </div>
  );
};
