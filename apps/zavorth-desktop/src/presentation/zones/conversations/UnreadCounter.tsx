import React from 'react';
import { useConversationText } from './conversationsI18n';

export interface UnreadCounterProps {
  readonly count: number;
}

export const UnreadCounter: React.FC<UnreadCounterProps> = ({ count }) => {
  const t = useConversationText();
  if (count <= 0) return null;
  const label = count > 99 ? '99+' : String(count);
  return (
    <span
      data-testid="unread-counter"
      aria-label={t('conversations.unreadAria', { count })}
      className="shrink-0 text-[11px] font-semibold tabular-nums leading-none text-zv-muted"
    >
      {label}
    </span>
  );
};
