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
      className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full border border-zv-line/70 bg-zv-sunken px-1.5 text-[11px] font-medium tabular-nums leading-none text-zv-secondary"
    >
      {label}
    </span>
  );
};
