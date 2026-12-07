import React, { useState, useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import { IconGitBranch, IconMessagePlus, IconQuote, IconTrash, IconX } from '@tabler/icons-react';
import {
  $activeEditingQuoteId,
  $composerQuotes,
  $focusedQuoteId,
  addComposerQuote,
  removeComposerQuote,
  setActiveEditingQuoteId,
  updateComposerQuoteComment,
  updateComposerQuoteGeometry,
  type QuoteHighlightRect,
} from '@/core/workspace/surfaceNavigationStore';

export interface SelectionToolbarProps {
  readonly onReply?: (selectedText: string) => void;
  readonly onStartSideChat?: (selectedText: string) => void;
  readonly onBranchSelection?: (selectedText: string) => void;
  readonly sourceSessionTitle?: string;
}

interface PendingSelectionGeometry {
  readonly toolbarTop: number;
  readonly toolbarLeft: number;
  readonly pinTop: number;
  readonly pinLeft: number;
  readonly highlightRects: readonly QuoteHighlightRect[];
}

function computeRangeGeometry(
  range: Range,
  container: HTMLElement,
): {
  readonly rect: DOMRect;
  readonly containerRect: DOMRect;
  readonly pinTop: number;
  readonly pinLeft: number;
  readonly highlightRects: readonly QuoteHighlightRect[];
} | null {
  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  const containerRect = container.getBoundingClientRect();
  const rawRects = Array.from(range.getClientRects()).filter(
    (r) => r.width > 1 && r.height > 1,
  );
  const highlightRects: QuoteHighlightRect[] = (rawRects.length > 0 ? rawRects : [rect]).map(
    (r) => ({
      top: r.top - containerRect.top + container.scrollTop,
      left: r.left - containerRect.left + container.scrollLeft,
      width: r.width,
      height: r.height,
    }),
  );
  const proseColumn = container.querySelector('.chat-thread-enter');
  const proseRect = proseColumn?.getBoundingClientRect();
  const gutterLeft = proseRect
    ? Math.max(14, proseRect.left - containerRect.left - 28)
    : Math.max(14, (highlightRects[0]?.left ?? 28) - 28);
  const firstRect = highlightRects[0]!;
  const pinTop = Math.max(8, firstRect.top + firstRect.height / 2 - 10);
  return { rect, containerRect, pinTop, pinLeft: gutterLeft, highlightRects };
}

export const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  onStartSideChat,
  onBranchSelection,
  sourceSessionTitle,
}) => {
  const t = useTranslator();
  const quotes = useStore($composerQuotes);
  const editingQuoteId = useStore($activeEditingQuoteId);
  const focusedQuoteId = useStore($focusedQuoteId);

  const [pendingGeom, setPendingGeom] = useState<PendingSelectionGeometry | null>(null);
  const [selectedText, setSelectedText] = useState('');
  const [commentDraft, setCommentDraft] = useState('');
  const [hoveredQuoteId, setHoveredQuoteId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingRangeRef = useRef<Range | null>(null);
  const quoteRangesRef = useRef<Map<string, Range>>(new Map());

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
        setPendingGeom(null);
        setSelectedText('');
        return;
      }

      const text = selection.toString().trim();
      if (text.length < 2) {
        setPendingGeom(null);
        return;
      }

      if (selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);
      const container = document.getElementById('chat-messages-container');
      if (!container || !container.contains(range.commonAncestorContainer)) {
        setPendingGeom(null);
        return;
      }

      const computed = computeRangeGeometry(range, container);
      if (!computed) {
        setPendingGeom(null);
        pendingRangeRef.current = null;
        return;
      }
      pendingRangeRef.current = range.cloneRange();

      setPendingGeom({
        toolbarTop: Math.max(
          12,
          computed.rect.top - computed.containerRect.top + container.scrollTop - 40,
        ),
        toolbarLeft: Math.max(
          150,
          Math.min(
            computed.containerRect.width - 150,
            computed.rect.left - computed.containerRect.left + computed.rect.width / 2,
          ),
        ),
        pinTop: computed.pinTop,
        pinLeft: computed.pinLeft,
        highlightRects: computed.highlightRects,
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
      setPendingGeom(null);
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

  // Re-anchor all active quote highlights and gutter pins on container resize (window resize, side-chat split, Studio toggle)
  useEffect(() => {
    const activeIds = new Set(quotes.map((q) => q.id));
    for (const storedId of quoteRangesRef.current.keys()) {
      if (!activeIds.has(storedId)) {
        quoteRangesRef.current.delete(storedId);
      }
    }
    if (quoteRangesRef.current.size === 0) return;

    const container = document.getElementById('chat-messages-container');
    if (!container) return;

    let rafId = 0;
    const recomputeAll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        for (const [id, range] of quoteRangesRef.current.entries()) {
          if (!container.contains(range.commonAncestorContainer)) continue;
          const computed = computeRangeGeometry(range, container);
          if (!computed) continue;
          updateComposerQuoteGeometry(id, {
            pinTop: computed.pinTop,
            pinLeft: computed.pinLeft,
            highlightRects: computed.highlightRects,
          });
        }
      });
    };

    const observer = new ResizeObserver(recomputeAll);
    observer.observe(container);
    const proseColumn = container.querySelector('.chat-thread-enter');
    if (proseColumn) observer.observe(proseColumn);
    window.addEventListener('resize', recomputeAll);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', recomputeAll);
    };
  }, [quotes.length]);

  const handleStartQuote = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!pendingGeom || !selectedText) return;
    const clonedRange = pendingRangeRef.current?.cloneRange() ?? null;
    const created = addComposerQuote({
      text: selectedText,
      comment: '',
      sourceTitle: sourceSessionTitle,
      pinTop: pendingGeom.pinTop,
      pinLeft: pendingGeom.pinLeft,
      highlightRects: pendingGeom.highlightRects,
    });
    window.getSelection()?.removeAllRanges();
    setPendingGeom(null);
    pendingRangeRef.current = null;
    setSelectedText('');
    if (created) {
      if (clonedRange) {
        quoteRangesRef.current.set(created.id, clonedRange);
      }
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
      {/* Translucent non-obstructing highlights over exact annotated text ranges */}
      {quotes.map((quote) => {
        if (!quote.highlightRects || quote.highlightRects.length === 0) return null;
        const isFocused = focusedQuoteId === quote.id;
        const isEmphasized =
          hoveredQuoteId === quote.id || editingQuote?.id === quote.id || isFocused;
        return (
          <React.Fragment key={`hl-${quote.id}`}>
            {quote.highlightRects.map((hr, rIdx) => (
              <div
                key={`hl-${quote.id}-${rIdx}`}
                data-testid="chat-annotation-highlight"
                style={{
                  top: `${hr.top - 1}px`,
                  left: `${hr.left - 2}px`,
                  width: `${hr.width + 4}px`,
                  height: `${hr.height + 2}px`,
                }}
                className={`absolute z-10 rounded-xs pointer-events-none transition-colors duration-150 ${
                  isEmphasized
                    ? 'bg-zv-accent/25 border-b-2 border-zv-accent'
                    : 'bg-zv-accent/14 border-b border-zv-accent/60'
                }`}
              />
            ))}
          </React.Fragment>
        );
      })}

      {/* Persistent numbered blue pins cleanly placed in the left margin gutter (zero text obstruction) */}
      {quotes.map((quote, idx) => {
        if (quote.pinTop === undefined || quote.pinLeft === undefined) return null;
        const isEditingThis = editingQuote?.id === quote.id;
        return (
          <div
            key={quote.id}
            data-testid="chat-annotation-pin"
            onMouseEnter={() => setHoveredQuoteId(quote.id)}
            onMouseLeave={() => setHoveredQuoteId((prev) => (prev === quote.id ? null : prev))}
            style={{
              top: `${quote.pinTop}px`,
              left: `${quote.pinLeft}px`,
            }}
            className="absolute z-40 group flex items-center pointer-events-auto select-none"
          >
            {/* Numbered blue pin badge in gutter */}
            <div className="relative flex flex-col items-center">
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
                  className="absolute -top-6 size-4.5 rounded-full bg-zv-surface border border-zv-line text-zv-muted hover:text-zv-primary flex items-center justify-center shadow-zv-md opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-all duration-150 cursor-pointer"
                >
                  <IconX size={10} />
                </button>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveEditingQuoteId(isEditingThis ? null : quote.id);
                }}
                data-testid={`chat-annotation-pin-badge-${idx + 1}`}
                title={quote.comment || quote.text}
                className={`size-5 rounded-full bg-zv-accent-solid text-white text-[11px] font-bold flex items-center justify-center shadow-zv-md hover:scale-110 transition-all duration-150 cursor-pointer ${
                  focusedQuoteId === quote.id
                    ? 'ring-4 ring-zv-accent/45 scale-115'
                    : 'ring-2 ring-zv-canvas'
                }`}
              >
                {idx + 1}
              </button>
            </div>

            {/* Single-surface borderless floating comment bubble positioned cleanly above the annotated line */}
            {isEditingThis && (
              <div
                data-testid="quote-comment-card"
                role="dialog"
                aria-label={t('studio.doc.quote')}
                className="absolute left-7 bottom-full mb-2 w-[296px] rounded-2xl border border-zv-line/80 bg-zv-raised/95 backdrop-blur-md px-3.5 py-3 shadow-zv-xl text-zv-primary animate-in fade-in zoom-in-95 slide-in-from-bottom-1 duration-150"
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
                    title={t('marketplace.action.delete')}
                    aria-label={t('marketplace.action.delete')}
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
          </div>
        );
      })}

      {/* Initial Selection Popover when selecting text */}
      {pendingGeom && selectedText && !editingQuote && (
        <div
          data-testid="chat-selection-popover"
          role="toolbar"
          aria-label={t('workspace.sideChat.hint')}
          style={{
            top: `${pendingGeom.toolbarTop}px`,
            left: `${pendingGeom.toolbarLeft}px`,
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
              setPendingGeom(null);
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

          {onBranchSelection && (
            <>
              <span className="w-px h-3.5 bg-zv-line/80" />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  onBranchSelection(selectedText);
                  window.getSelection()?.removeAllRanges();
                  setPendingGeom(null);
                }}
                data-testid="chat-selection-branch"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-zv-hover transition-colors cursor-pointer whitespace-nowrap"
                title={t('chat.selection.branch')}
              >
                <IconGitBranch size={13} className="text-zv-secondary" />
                <span>{t('chat.selection.branch')}</span>
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
};
