import React, { useState } from 'react';
import { Icon } from '../../icons';
import type { ChatMessage } from './types';
import { ActionApprovalCard } from './ActionApprovalCard';
import { useTranslator } from '../../i18n';
import { TurnTokenomicsBadge } from './TurnTokenomicsBadge';
import { RichMessageBody, type RichMessageBodyProps } from './RichMessageBody';
import type { MediaLightboxItem } from './MediaLightbox';

export interface MessageBubbleProps {
  readonly message: ChatMessage;
  readonly onCopy?: ((text: string) => void) | undefined;
  readonly onApprove?: ((approvalId: string) => void) | undefined;
  readonly onReject?: ((approvalId: string, reason?: string) => void) | undefined;
  readonly onDefer?: ((approvalId: string) => void) | undefined;
  readonly onCustomFeedback?: ((approvalId: string, feedback: string) => void) | undefined;
  readonly onOpenLightbox?: ((item: MediaLightboxItem) => void) | undefined;
  readonly renderCodeContent?: RichMessageBodyProps['renderCodeContent'];
  readonly renderWidget?: RichMessageBodyProps['renderWidget'];
  readonly className?: string | undefined;
}

const LONG_MESSAGE_THRESHOLD = 900;

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  onCopy,
  onApprove,
  onReject,
  onDefer,
  onCustomFeedback,
  onOpenLightbox,
  renderCodeContent,
  renderWidget,
  className = '',
}) => {
  const t = useTranslator();
  const isUser = message.role === 'user';
  const [isCopied, setIsCopied] = useState(false);
  const [isThinkingOpen, setIsThinkingOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const isLongMessage = !isUser && message.content.length > LONG_MESSAGE_THRESHOLD;

  const handleCopy = () => {
    onCopy?.(message.content);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const formattedTime = new Date(message.timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isUser) {
    return (
      <div
        className={`w-full rounded-2xl bg-zv-overlay border border-zv-line-subtle p-3 my-2 text-zv-primary transition-all group ${className}`}
      >
        {/* User Bubble Grid Header: Timestamp & Actions */}
        <div className="flex items-center justify-end text-[11px] text-zv-muted mb-1 select-none">
          <div className="flex items-center gap-2">
            <span>{formattedTime}</span>
            <button
              type="button"
              onClick={handleCopy}
              className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded hover:bg-zv-hover hover:text-zv-primary text-zv-muted cursor-pointer"
              title={t('chat.bubble.copyMessage')}
            >
              <span className="text-[10px]">
                {isCopied ? t('action.copied') : t('action.copy')}
              </span>
            </button>
          </div>
        </div>

        {/* Message Content */}
        <div className="text-[13.5px] leading-relaxed break-words text-zv-primary font-sans select-text">
          <RichMessageBody
            content={message.content}
            attachments={message.attachments}
            widgetIds={message.widgetIds}
            onOpenLightbox={onOpenLightbox}
            renderCodeContent={renderCodeContent}
            renderWidget={renderWidget}
          />
        </div>
      </div>
    );
  }

  // Assistant Message
  return (
    <div className={`w-full py-2 my-1 text-zv-primary group flex flex-col gap-1.5 ${className}`}>
      {/* Header: Assistant Identity & Time */}
      <div className="flex items-center justify-between text-[11px] text-zv-muted select-none">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-zv-accent animate-pulse" />
          <span className="font-semibold text-zv-secondary text-[12px]">
            {t('chat.bubble.author')}
          </span>
          {message.isStreaming && (
            <span className="text-[10.5px] font-mono text-zv-accent">
              {t('chat.bubble.generating')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <span>{formattedTime}</span>
          <button
            type="button"
            onClick={handleCopy}
            className="opacity-0 group-hover:opacity-100 transition-opacity px-1.5 py-0.5 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary cursor-pointer text-[10.5px]"
            title={t('chat.bubble.copyResponse')}
          >
            {isCopied ? t('action.copied') : t('action.copy')}
          </button>
        </div>
      </div>

      {/* Thinking / Reasoning Accordion (Folding) */}
      {message.thoughtProcess && (
        <div className="my-1 rounded-xl bg-zv-sunken border border-zv-line-subtle overflow-hidden">
          <button
            type="button"
            onClick={() => setIsThinkingOpen(!isThinkingOpen)}
            className="w-full flex items-center justify-between px-3 py-1.5 text-left text-[11px] text-zv-secondary hover:bg-zv-hover transition-colors cursor-pointer select-none"
          >
            <div className="flex items-center gap-2">
              <Icon name="chrome.sparkles" size={12} className="text-zv-accent" />
              <span className="font-medium">{t('chat.bubble.thinking')}</span>
              {message.thinkingDurationMs && (
                <span className="font-mono text-[10px] text-zv-muted">
                  ({(message.thinkingDurationMs / 1000).toFixed(1)}s)
                </span>
              )}
            </div>
            <span className="text-zv-muted text-[10px]">
              {isThinkingOpen ? t('action.hide') : t('action.show')}
            </span>
          </button>

          {isThinkingOpen && (
            <div className="p-3 text-[12px] font-mono leading-relaxed text-zv-muted border-t border-zv-line-subtle whitespace-pre-wrap break-words bg-zv-code">
              {message.thoughtProcess}
            </div>
          )}
        </div>
      )}

      {/* Main Content with Optional Fade Mask on Long Messages */}
      <div className="relative">
        <div
          style={
            isLongMessage && !isExpanded
              ? {
                  maxHeight: '260px',
                  overflow: 'hidden',
                  maskImage: 'linear-gradient(to bottom, #000 65%, transparent 100%)',
                  WebkitMaskImage: 'linear-gradient(to bottom, #000 65%, transparent 100%)',
                }
              : undefined
          }
          className="text-[13.5px] leading-relaxed text-zv-primary break-words select-text"
        >
          <RichMessageBody
            content={message.content}
            attachments={message.attachments}
            widgetIds={message.widgetIds}
            isStreaming={message.isStreaming}
            onOpenLightbox={onOpenLightbox}
            renderCodeContent={renderCodeContent}
            renderWidget={renderWidget}
          />
        </div>

        {/* Long Message Expansion Toggle */}
        {isLongMessage && (
          <div className="flex justify-center mt-1">
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="px-3 py-1 rounded-full text-[11px] font-medium bg-zv-sunken hover:bg-zv-hover border border-zv-line-subtle text-zv-secondary hover:text-zv-primary transition-all cursor-pointer shadow-zv-sm"
            >
              {isExpanded ? t('action.collapseResponse') : t('action.expandResponse')}
            </button>
          </div>
        )}
      </div>

      {/* Embedded Approval Card (Calm Approvals) */}
      {message.approvalRequest && onApprove && onReject && (
        <ActionApprovalCard
          request={message.approvalRequest}
          onApprove={onApprove}
          onReject={onReject}
          onDefer={onDefer}
          onFeedback={onCustomFeedback}
        />
      )}

      {/* Turn Tokenomics Footer */}
      {message.tokenomics && (
        <div className="mt-1 pt-1 border-t border-zv-line-subtle/30 flex items-center justify-between">
          <TurnTokenomicsBadge tokenomics={message.tokenomics} />
        </div>
      )}
    </div>
  );
};
