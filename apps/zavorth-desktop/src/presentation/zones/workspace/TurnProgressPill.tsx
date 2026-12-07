import React from 'react';
import { IconSparkles } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';

export interface TurnProgressPillProps {
  readonly visible: boolean;
  readonly activeStepLabel?: string | undefined;
  readonly activeSpecialistCount?: number | undefined;
}

/**
 * Quiet, minimal live turn progress pill perched directly above the composer
 * only while the agent or parallel subagents are actively running.
 */
export const TurnProgressPill: React.FC<TurnProgressPillProps> = ({
  visible,
  activeStepLabel,
  activeSpecialistCount = 0,
}) => {
  const t = useTranslator();
  if (!visible) return null;

  const label = activeStepLabel?.trim()
    ? t('chat.progress.running', { step: activeStepLabel.trim() })
    : t('chat.working.thinking');

  return (
    <div
      data-testid="turn-progress-pill"
      role="status"
      aria-live="polite"
      className="mx-auto mb-1.5 flex w-fit max-w-[92%] items-center gap-2 rounded-full border border-zv-line/65 bg-zv-raised/85 px-3 py-1 text-[11.5px] text-zv-secondary backdrop-blur-md shadow-xs zv-animate-enter"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-zv-accent animate-pulse shrink-0" />
      <IconSparkles size={12} className="text-zv-muted shrink-0" aria-hidden="true" />
      <span className="truncate font-medium text-zv-primary/90">{label}</span>
      {activeSpecialistCount > 0 && (
        <span className="rounded-full bg-zv-accent-soft px-1.5 py-0.5 font-mono text-[10px] text-zv-accent shrink-0">
          {t('chat.progress.subagents', { count: activeSpecialistCount })}
        </span>
      )}
    </div>
  );
};
