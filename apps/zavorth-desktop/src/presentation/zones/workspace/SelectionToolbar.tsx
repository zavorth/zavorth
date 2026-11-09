import React, { useState, useEffect, useRef } from 'react';
import { IconMessagePlus, IconArrowBackUp } from '@tabler/icons-react';

export interface SelectionToolbarProps {
  readonly onReply?: (selectedText: string) => void;
  readonly onStartSideChat?: (selectedText: string) => void;
}

export const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  onReply,
  onStartSideChat,
}) => {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [selectedText, setSelectedText] = useState('');
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleSelectionChange = () => {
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

      const range = selection.getRangeAt(0);
      const container = document.getElementById('chat-messages-container');
      if (!container || !container.contains(range.commonAncestorContainer)) {
        setPosition(null);
        return;
      }

      const rect = range.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();

      // Position directly above the selected text
      setPosition({
        top: rect.top - containerRect.top + container.scrollTop - 36,
        left: rect.left - containerRect.left + rect.width / 2,
      });
      setSelectedText(text);
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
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
      className="absolute z-50 flex items-center gap-1 bg-[#222129] border border-[#302f3c] rounded-xl px-1.5 py-1 shadow-2xl text-[11px] font-medium text-[#c4c1d2] select-none pointer-events-auto"
    >
      <button
        onClick={() => {
          onStartSideChat?.(selectedText);
          window.getSelection()?.removeAllRanges();
          setPosition(null);
        }}
        className="flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-[#2c2a38] hover:text-[#f0edf5] transition-colors"
      >
        <IconMessagePlus size={12} className="text-[#8e8b9a]" />
        <span>Start a side chat</span>
      </button>

      <span className="w-[1px] h-3 bg-[#302f3c] mx-0.5" />

      <button
        onClick={() => {
          onReply?.(selectedText);
          window.getSelection()?.removeAllRanges();
          setPosition(null);
        }}
        className="flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-[#2c2a38] hover:text-[#f0edf5] transition-colors"
      >
        <IconArrowBackUp size={12} className="text-[#8e8b9a]" />
        <span>Reply</span>
      </button>
    </div>
  );
};
