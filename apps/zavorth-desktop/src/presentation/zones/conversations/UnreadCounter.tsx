import React from 'react';
import { useConversationText } from './conversationsI18n';

export interface UnreadCounterProps {
  readonly count: number;
}

export const UnreadCounter: React.FC<UnreadCounterProps> = ({ count }) => {
  const t = useConversationText();
  if (count <= 0) return null;
  const display = count > 99 ? '99+' : String(count);
  return (
    <span
      className="inline-flex min-w-5 items-center justify-center rounded-full bg-zv-accent-solid px-1.5 py-0.5 text-[11px] font-semibold text-zv-accent-contrast"
      aria-label={t('conversations.unreadLabel', { count })}
      data-testid="unread-counter"
    >
      {display}
    </span>
  );
};
