import React, { useState, useEffect, useRef } from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconMessagePlus, IconArrowBackUp } from '@tabler/icons-react';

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
      if (!text) {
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
      const containerRect = container.getBoundingClientRect();

      // Position cleanly 8px above the top edge of selected text
      setPosition({
        top: Math.max(8, rect.top - containerRect.top + container.scrollTop - 36),
        left: rect.left - containerRect.left + rect.width / 2,
      });
      setSelectedText(text);
    };

    const handleMouseUp = () => {
      setTimeout(updateSelection, 20);
    };

    document.addEventListener('selectionchange', updateSelection);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('selectionchange', updateSelection);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  if (!position || !selectedText) return null;

  return (
    <div
      ref={toolbarRef}
      style={{
        top: `${position.top}px`,
        left: `${position.left}px`,
        transform: 'translateX(-50%)',
      }}
      className="absolute z-50 flex items-center gap-0.5 bg-zv-raised border border-zv-line-strong rounded-md px-1.5 py-1 shadow-zv-lg text-[12px] font-normal text-zv-primary select-none pointer-events-auto transition-all duration-150 animate-in fade-in zoom-in-95"
    >
      <button
        onClick={(e) => {
          e.stopPropagation();
          onStartSideChat?.(selectedText);
          window.getSelection()?.removeAllRanges();
          setPosition(null);
        }}
        className="px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
        title={t('workspace.sideChat.hint')}
      >
        <span>{t('workspace.sideChat.start')}</span>
      </button>

      <span className="w-[1px] h-3 bg-zv-overlay mx-0.5" />

      <button
        onClick={(e) => {
          e.stopPropagation();
          onReply?.(selectedText);
          window.getSelection()?.removeAllRanges();
          setPosition(null);
        }}
        className="px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
        title={t('workspace.sideChat.quote')}
      >
        <span>Reply</span>
      </button>
    </div>
  );
};
