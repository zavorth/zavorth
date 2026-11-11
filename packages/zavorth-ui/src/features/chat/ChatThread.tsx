import React, { useEffect, useRef } from 'react';
import { Icon } from '../../icons';
import type { ChatMessage } from './types';
import { useTranslator } from '../../i18n';
import { MessageBubble } from './MessageBubble';

export interface ChatThreadProps {
  readonly messages: readonly ChatMessage[];
  readonly isStreaming?: boolean | undefined;
  readonly onCopy?: ((text: string) => void) | undefined;
  readonly onApprove?: ((approvalId: string) => void) | undefined;
  readonly onReject?: ((approvalId: string, reason?: string) => void) | undefined;
  readonly onDefer?: ((approvalId: string) => void) | undefined;
  readonly onCustomFeedback?: ((approvalId: string, feedback: string) => void) | undefined;
  readonly onStarterClick?: ((prompt: string) => void) | undefined;
  readonly className?: string | undefined;
}

/** The starter prompts the operator can send without typing anything. */
const STARTER_PROMPT_KEYS = [
  'chat.thread.starter.refactor',
  'chat.thread.starter.audit',
  'chat.thread.starter.diff',
  'chat.thread.starter.boundaries',
] as const;

export const ChatThread: React.FC<ChatThreadProps> = ({
  messages,
  isStreaming = false,
  onCopy,
  onApprove,
  onReject,
  onDefer,
  onCustomFeedback,
  onStarterClick,
  className = '',
}) => {
  const t = useTranslator();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof bottomRef.current?.scrollIntoView === 'function') {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isStreaming]);

  if (messages.length === 0) {
    return (
      <div className={`flex-1 flex flex-col items-center justify-center p-6 text-center select-none ${className}`}>
        <div className="w-10 h-10 rounded-2xl bg-zv-sunken border border-zv-line-subtle flex items-center justify-center text-zv-accent mb-3 shadow-zv-sm">
          <Icon name="chrome.message" size={20} />
        </div>
        <h3 className="text-[16px] font-semibold text-zv-primary mb-1">
          {t('chat.thread.emptyTitle')}</h3>
        <p className="text-[12.5px] text-zv-muted max-w-sm mb-6 leading-relaxed">
          {t('chat.thread.emptyBody')}</p>

        {onStarterClick && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-lg w-full text-left">
            {STARTER_PROMPT_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => onStarterClick(t(key))}
                className="p-2.5 rounded-xl bg-zv-sunken hover:bg-zv-hover border border-zv-line-subtle text-[12px] text-zv-secondary hover:text-zv-primary transition-all cursor-pointer text-left leading-snug"
              >
                {t(key)}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`flex-1 overflow-y-auto px-4 py-2 flex flex-col gap-2 scrollbar-none ${className}`}>
      {messages.map((msg) => (
        <MessageBubble
          key={msg.id}
          message={msg}
          onCopy={onCopy}
          onApprove={onApprove}
          onReject={onReject}
          onDefer={onDefer}
          onCustomFeedback={onCustomFeedback}
        />
      ))}
      <div ref={bottomRef} className="h-2 shrink-0" />
    </div>
  );
};
