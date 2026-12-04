import React from 'react';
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
      className="inline-flex items-center gap-1.5 rounded-full border border-zv-line bg-zv-sunken px-2.5 py-1 text-[11px] font-medium text-zv-secondary"
    >
      <span>
        {t('conversations.humanWaiting')} ({pendingCount})
      </span>
    </div>
  );
};
