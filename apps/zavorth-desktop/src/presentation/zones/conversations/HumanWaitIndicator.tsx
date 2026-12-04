import React from 'react';
import { IconClock } from '@tabler/icons-react';
import { useConversationText } from './conversationsI18n';

export interface HumanWaitIndicatorProps {
  readonly pendingCount: number;
}

export const HumanWaitIndicator: React.FC<HumanWaitIndicatorProps> = ({ pendingCount }) => {
  const t = useConversationText();
  if (pendingCount <= 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="human-wait-indicator"
      className="inline-flex items-center gap-1.5 rounded-lg border border-zv-line/80 bg-zv-canvas px-2 py-1 text-[11.5px] font-medium text-zv-secondary shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
    >
      <IconClock size={13} stroke={1.75} className="shrink-0 text-zv-muted" aria-hidden="true" />
      <span className="truncate">{t('conversations.humanWaiting')}</span>
      <span className="inline-flex h-[17px] min-w-[17px] shrink-0 items-center justify-center rounded-md bg-zv-sunken px-1 text-[10.5px] font-semibold tabular-nums leading-none text-zv-primary">
        {pendingCount}
      </span>
    </div>
  );
};
