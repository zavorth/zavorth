import React, { useState, useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import { IconMessagePlus, IconQuote, IconTrash, IconX } from '@tabler/icons-react';
import {
  $activeEditingQuoteId,
  $composerQuotes,
  addComposerQuote,
  removeComposerQuote,
  setActiveEditingQuoteId,
  updateComposerQuoteComment,
} from '@/core/workspace/surfaceNavigationStore';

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
  const quotes = useStore($composerQuotes);
  const editingQuoteId = useStore($activeEditingQuoteId);

  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [selectedText, setSelectedText] = useState('');
  const [commentDraft, setCommentDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const editingQuote = editingQuoteId
    ? quotes.find((q) => q.id === editingQuoteId) ?? null
    : null;

  useEffect(() => {
    if (editingQuote) {
      setCommentDraft(editingQuote.comment);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [editingQuote?.id]);

  useEffect(() => {
    const updateSelection = () => {
      if ($activeEditingQuoteId.get()) return;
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
        top: Math.max(12, rect.top - containerRect.top + container.scrollTop - 40),
        left: Math.max(
          150,
          Math.min(containerRect.width - 150, rect.left - containerRect.left + rect.width / 2),
        ),
      });
      setSelectedText(text);
    };

    const handleMouseUp = () => {
      if ($activeEditingQuoteId.get()) return;
      requestAnimationFrame(updateSelection);
    };

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest('[data-testid="chat-selection-popover"]') ||
        target?.closest('[data-testid="quote-comment-card"]') ||
        target?.closest('[data-testid="chat-annotation-pin"]')
      ) {
        return;
      }
      setPosition(null);
      if ($activeEditingQuoteId.get()) {
        setActiveEditingQuoteId(null);
      }
    };

    document.addEventListener('selectionchange', updateSelection);
    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('selectionchange', updateSelection);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, []);

  const handleStartQuote = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!position || !selectedText) return;
    const created = addComposerQuote({
      text: selectedText,
      comment: '',
      sourceTitle: sourceSessionTitle,
      pinTop: position.top + 18,
      pinLeft: position.left,
    });
    window.getSelection()?.removeAllRanges();
    setPosition(null);
    setSelectedText('');
    if (created) {
      setCommentDraft('');
      setActiveEditingQuoteId(created.id);
    }
  };

  const handleSaveComment = () => {
    if (!editingQuote) return;
    updateComposerQuoteComment(editingQuote.id, commentDraft);
    setActiveEditingQuoteId(null);
  };

  const handleCancelComment = () => {
    setActiveEditingQuoteId(null);
  };

  const handleDeleteEditing = () => {
    if (!editingQuote) return;
    removeComposerQuote(editingQuote.id);
    setActiveEditingQuoteId(null);
  };

  return (
    <>
      {/* Persistent numbered blue annotation pins anchored over annotated text */}
      {quotes.map((quote, idx) => {
        if (quote.pinTop === undefined || quote.pinLeft === undefined) return null;
        const isEditingThis = editingQuote?.id === quote.id;
        return (
          <div
            key={quote.id}
            data-testid="chat-annotation-pin"
            style={{
              top: `${quote.pinTop}px`,
              left: `${quote.pinLeft}px`,
              transform: 'translateX(-50%)',
            }}
            className="absolute z-40 group flex flex-col items-center pointer-events-auto select-none"
          >
            {/* Single-surface borderless floating comment bubble (no card-inside-card) */}
            {isEditingThis && (
              <div
                data-testid="quote-comment-card"
                role="dialog"
                aria-label={t('studio.doc.quote')}
                className="mb-2 w-[296px] rounded-2xl border border-zv-line/80 bg-zv-raised/95 backdrop-blur-md px-3.5 py-3 shadow-zv-xl text-zv-primary animate-in fade-in zoom-in-95 slide-in-from-bottom-1 duration-150"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSaveComment();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      handleCancelComment();
                    }
                  }}
                  data-testid="quote-comment-input"
                  placeholder={t('workspace.sideChat.quote')}
                  className="w-full bg-transparent border-0 outline-none text-[13px] leading-snug text-zv-primary placeholder:text-zv-muted/70 mb-3"
                />

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleDeleteEditing}
                    data-testid="quote-comment-delete"
                    title={t('action.delete')}
                    aria-label={t('action.delete')}
                    className="p-1.5 rounded-lg text-zv-muted hover:text-zv-danger hover:bg-zv-hover transition-colors cursor-pointer"
                  >
                    <IconTrash size={14} />
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCancelComment}
                      data-testid="quote-comment-cancel"
                      className="px-2.5 py-1 rounded-full text-[12px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      {t('action.cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveComment}
                      data-testid="quote-comment-submit"
                      className="px-3.5 py-1 rounded-full text-[12px] font-semibold bg-zv-primary text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      {t('action.save')}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Quick hover dismiss X above blue pin (when not editing) */}
            {!isEditingThis && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeComposerQuote(quote.id);
                }}
                data-testid="chat-annotation-pin-remove"
                title={t('composer.removeAttachment')}
                aria-label={t('composer.removeAttachment')}
                className="mb-1 size-5 rounded-full bg-zv-surface border border-zv-line text-zv-muted hover:text-zv-primary flex items-center justify-center shadow-zv-md opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-all duration-150 cursor-pointer"
              >
                <IconX size={11} />
              </button>
            )}

            {/* Numbered blue pin badge */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveEditingQuoteId(isEditingThis ? null : quote.id);
              }}
              data-testid={`chat-annotation-pin-badge-${idx + 1}`}
              title={quote.comment || quote.text}
              className="size-5 rounded-full bg-zv-accent-solid text-white text-[11px] font-bold flex items-center justify-center shadow-zv-md ring-2 ring-zv-canvas hover:scale-110 transition-transform duration-150 cursor-pointer"
            >
              {idx + 1}
            </button>
          </div>
        );
      })}

      {/* Initial Selection Popover when selecting text */}
      {position && selectedText && !editingQuote && (
        <div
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
            onClick={handleStartQuote}
            data-testid="chat-selection-quote"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-zv-hover transition-colors cursor-pointer whitespace-nowrap"
            title={t('workspace.sideChat.quote')}
          >
            <IconQuote size={13} className="text-zv-secondary" />
            <span>{t('studio.doc.quote')}</span>
          </button>
        </div>
      )}
    </>
  );
};
