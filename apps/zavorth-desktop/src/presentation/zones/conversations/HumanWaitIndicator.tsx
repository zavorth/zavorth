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
      className="flex items-center gap-2 rounded-md border border-zv-line-warning bg-zv-warning-soft px-3 py-1.5 text-xs font-medium text-zv-warning"
    >
      <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-zv-warning-solid" />
      <span>
        {t('conversations.humanWaiting')} ({pendingCount})
      </span>
    </div>
  );
};
