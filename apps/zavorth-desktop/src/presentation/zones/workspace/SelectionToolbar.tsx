import React, { useState, useEffect, useRef } from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconMessagePlus, IconQuote, IconCornerDownLeft, IconX } from '@tabler/icons-react';
import { addComposerQuote } from '@/core/workspace/surfaceNavigationStore';

export interface SelectionToolbarProps {
  readonly onReply?: (selectedText: string) => void;
  readonly onStartSideChat?: (selectedText: string) => void;
  readonly sourceSessionTitle?: string;
}

export const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  onStartSideChat,
  sourceSessionTitle,
}) => {
  const t = useTranslator();
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [selectedText, setSelectedText] = useState('');
  const [isCommenting, setIsCommenting] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const toolbarRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const updateSelection = () => {
      if (isCommenting) return;
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.toString().trim()) {
        setPosition(null);
        setSelectedText('');
        return;
      }

      const text = selection.toString().trim();
      if (text.length < 2) {
        setPosition(null);
        return;
      }

      if (selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);
      const container = document.getElementById('chat-messages-container');
      if (!container || !container.contains(range.commonAncestorContainer)) {
        setPosition(null);
        return;
      }

      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setPosition(null);
        return;
      }
      const containerRect = container.getBoundingClientRect();

      setPosition({
        top: Math.max(8, rect.top - containerRect.top + container.scrollTop - 42),
        left: Math.max(150, Math.min(containerRect.width - 150, rect.left - containerRect.left + rect.width / 2)),
      });
      setSelectedText(text);
    };

    const handleMouseUp = () => {
      if (isCommenting) return;
      requestAnimationFrame(updateSelection);
    };

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest('[data-testid="chat-selection-popover"]') ||
        target?.closest('[data-testid="quote-comment-card"]')
      ) {
        return;
      }
      setIsCommenting(false);
      setCommentDraft('');
      setPosition(null);
    };

    document.addEventListener('selectionchange', updateSelection);
    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('selectionchange', updateSelection);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [isCommenting]);

  useEffect(() => {
    if (isCommenting) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isCommenting]);

  if (!position || !selectedText) return null;

  const commitQuote = () => {
    addComposerQuote({
      text: selectedText,
      comment: commentDraft,
      sourceTitle: sourceSessionTitle,
    });
    window.getSelection()?.removeAllRanges();
    setIsCommenting(false);
    setCommentDraft('');
    setPosition(null);
    setSelectedText('');
  };

  const cancelComment = () => {
    setIsCommenting(false);
    setCommentDraft('');
    setPosition(null);
  };

  if (isCommenting) {
    return (
      <div
        ref={toolbarRef}
        data-testid="quote-comment-card"
        role="dialog"
        aria-label={t('studio.doc.quote')}
        style={{
          top: `${Math.max(12, position.top + 36)}px`,
          left: `${position.left}px`,
          transform: 'translateX(-50%)',
        }}
        className="absolute z-50 w-[300px] rounded-xl border border-zv-line bg-zv-surface/95 backdrop-blur-md p-2.5 shadow-zv-xl text-zv-primary select-none pointer-events-auto animate-in fade-in zoom-in-95 slide-in-from-top-1 duration-150"
      >
        <div className="flex items-start justify-between gap-2 mb-2">
          <blockquote className="border-l-2 border-zv-accent/70 pl-2.5 text-[11.5px] leading-relaxed text-zv-muted line-clamp-2 flex-1 min-w-0">
            {selectedText}
          </blockquote>
          <button
            type="button"
            onClick={cancelComment}
            title={t('action.close')}
            aria-label={t('action.close')}
            className="p-0.5 rounded text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors shrink-0 cursor-pointer"
          >
            <IconX size={12} />
          </button>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg bg-zv-sunken/80 border border-zv-line/80 focus-within:border-zv-line-strong px-2.5 py-1.5 transition-colors">
          <input
            ref={inputRef}
            type="text"
            value={commentDraft}
            onChange={(e) => setCommentDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                commitQuote();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelComment();
              }
            }}
            data-testid="quote-comment-input"
            placeholder={t('workspace.sideChat.quote')}
            className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[12px] text-zv-primary placeholder:text-zv-muted/75"
          />
          <button
            type="button"
            onClick={commitQuote}
            data-testid="quote-comment-submit"
            title={t('action.save')}
            aria-label={t('action.save')}
            className="inline-flex items-center justify-center size-6 rounded-md bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary transition-colors shrink-0 cursor-pointer"
          >
            <IconCornerDownLeft size={12} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={toolbarRef}
      data-testid="chat-selection-popover"
      role="toolbar"
      aria-label={t('workspace.sideChat.hint')}
      style={{
        top: `${position.top}px`,
        left: `${position.left}px`,
        transform: 'translateX(-50%)',
      }}
      className="absolute z-50 flex items-center gap-0.5 bg-zv-surface/95 backdrop-blur-md border border-zv-line rounded-lg px-1 py-1 shadow-zv-xl text-[12px] font-medium text-zv-primary select-none pointer-events-auto transition-all duration-150 animate-in fade-in zoom-in-95"
    >
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          onStartSideChat?.(selectedText);
          window.getSelection()?.removeAllRanges();
          setPosition(null);
        }}
        data-testid="chat-selection-start-side"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-zv-hover transition-colors cursor-pointer whitespace-nowrap"
        title={t('workspace.sideChat.hint')}
      >
        <IconMessagePlus size={13} className="text-zv-secondary" />
        <span>{t('workspace.sideChat.start')}</span>
      </button>

      <span className="w-px h-3.5 bg-zv-line/80" />

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          setIsCommenting(true);
        }}
        data-testid="chat-selection-quote"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-zv-hover transition-colors cursor-pointer whitespace-nowrap"
        title={t('workspace.sideChat.quote')}
      >
        <IconQuote size={13} className="text-zv-secondary" />
        <span>{t('studio.doc.quote')}</span>
      </button>
    </div>
  );
};
