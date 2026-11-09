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

      // Position directly above the selected text within container coordinate space
      setPosition({
        top: Math.max(8, rect.top - containerRect.top + container.scrollTop - 38),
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
      className="absolute z-50 flex items-center gap-1 bg-[#1a1921] border border-[#2d2c39] rounded-lg px-1.5 py-1 shadow-2xl text-[11px] font-medium text-[#c4c1d2] select-none pointer-events-auto transition-opacity duration-150 animate-in fade-in"
    >
      <button
        onClick={(e) => {
          e.stopPropagation();
          onStartSideChat?.(selectedText);
          window.getSelection()?.removeAllRanges();
          setPosition(null);
        }}
        className="flex items-center gap-1 px-2 py-0.5 rounded hover:bg-[#252430] hover:text-[#ededef] transition-colors cursor-pointer"
      >
        <IconMessagePlus size={12} className="text-[#8e8b9d]" />
        <span>Start a side chat</span>
      </button>

      <span className="w-[1px] h-3 bg-[#2d2c39] mx-0.5" />

      <button
        onClick={(e) => {
          e.stopPropagation();
          onReply?.(selectedText);
          window.getSelection()?.removeAllRanges();
          setPosition(null);
        }}
        className="flex items-center gap-1 px-2 py-0.5 rounded hover:bg-[#252430] hover:text-[#ededef] transition-colors cursor-pointer"
      >
        <IconArrowBackUp size={12} className="text-[#8e8b9d]" />
        <span>Reply</span>
      </button>
    </div>
  );
};
