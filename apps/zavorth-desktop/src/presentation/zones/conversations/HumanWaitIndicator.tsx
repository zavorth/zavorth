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
      className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-zv-secondary"
    >
      <IconClock size={13} stroke={1.7} className="shrink-0 text-zv-muted" aria-hidden="true" />
      <span className="truncate">{t('conversations.humanWaiting')}</span>
      <span className="tabular-nums text-[11px] font-semibold text-zv-primary">
        {pendingCount}
      </span>
    </div>
  );
};
