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
      className="mx-auto flex w-full max-w-[780px] items-center gap-2 px-7 py-1 text-xs text-zv-muted motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
      role="status"
      aria-live="polite"
      data-testid="typing-indicator"
    >
      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
        <span className="h-1.5 w-1.5 rounded-full bg-zv-muted/70 motion-safe:animate-bounce [animation-delay:0ms]" />
        <span className="h-1.5 w-1.5 rounded-full bg-zv-muted/70 motion-safe:animate-bounce [animation-delay:120ms]" />
        <span className="h-1.5 w-1.5 rounded-full bg-zv-muted/70 motion-safe:animate-bounce [animation-delay:240ms]" />
      </span>
      <span>{label}</span>
    </div>
  );
};
