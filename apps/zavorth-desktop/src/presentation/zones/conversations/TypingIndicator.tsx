import React from 'react';
import { useConversationText } from './conversationsI18n';

export interface TypingIndicatorProps {
  readonly typers: readonly string[];
}

export const TypingIndicator: React.FC<TypingIndicatorProps> = ({ typers }) => {
  const t = useConversationText();
  if (typers.length === 0) return null;
  const label = typers.length === 1
    ? t('conversations.typingSingle', { name: typers[0]! })
    : t('conversations.typingMultiple', { count: typers.length });

  return (
    <div
      className="px-3 py-1 text-xs text-zinc-400"
      role="status"
      aria-live="polite"
      data-testid="typing-indicator"
    >
      {label}
    </div>
  );
};
