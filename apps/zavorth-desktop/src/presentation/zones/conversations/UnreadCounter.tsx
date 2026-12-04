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
      className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-zv-primary px-1.5 text-[10px] font-semibold leading-none text-zv-canvas"
      aria-label={t('conversations.unreadLabel', { count })}
      data-testid="unread-counter"
    >
      {display}
    </span>
  );
};
