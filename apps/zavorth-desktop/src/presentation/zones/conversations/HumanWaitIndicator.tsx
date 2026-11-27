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
      className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200"
    >
      <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-amber-400" />
      <span>
        {t('conversations.humanWaiting')} ({pendingCount})
      </span>
    </div>
  );
};
