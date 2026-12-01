import React, { useState, useEffect, useRef } from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconMessagePlus, IconQuote } from '@tabler/icons-react';
import { injectComposerContext } from '@/core/workspace/surfaceNavigationStore';

export interface SelectionToolbarProps {
  readonly onReply?: (selectedText: string) => void;
  readonly onStartSideChat?: (selectedText: string) => void;
}

export const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  onReply,
  onStartSideChat,
}) => {
  const t = useTranslator();
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [selectedText, setSelectedText] = useState('');
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const updateSelection = () => {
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
        top: Math.max(8, rect.top - containerRect.top + container.scrollTop - 40),
        left: Math.max(110, Math.min(containerRect.width - 110, rect.left - containerRect.left + rect.width / 2)),
      });
      setSelectedText(text);
    };

    const handleMouseUp = () => {
      requestAnimationFrame(updateSelection);
    };

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-testid="chat-selection-popover"]')) return;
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
  }, []);

  if (!position || !selectedText) return null;

  const handleQuote = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (onReply) {
      onReply(selectedText);
    } else {
      const quoted = selectedText
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
      injectComposerContext(`${quoted}\n\n`);
    }
    window.getSelection()?.removeAllRanges();
    setPosition(null);
  };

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
        onClick={handleQuote}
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
