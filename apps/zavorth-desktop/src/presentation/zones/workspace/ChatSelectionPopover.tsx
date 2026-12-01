import React, { useEffect, useState } from 'react';
import { IconCopy, IconMessagePlus, IconLayoutSidebarRight } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { injectComposerContext } from '@/core/workspace/surfaceNavigationStore';
import { openRightPaneTab } from '@/core/workspace/workspaceLayoutStorage';
import { $activeSideQuery } from '@/core/workspace/previewOverlayStore';

export interface ChatSelectionPopoverProps {
  readonly containerRef: React.RefObject<HTMLElement | null>;
}

interface SelectionOverlayState {
  readonly text: string;
  readonly top: number;
  readonly left: number;
}

export const ChatSelectionPopover: React.FC<ChatSelectionPopoverProps> = ({ containerRef }) => {
  const t = useTranslator();
  const [selectionState, setSelectionState] = useState<SelectionOverlayState | null>(null);

  useEffect(() => {
    const syncSelection = () => {
      const container = containerRef.current;
      if (!container) {
        setSelectionState(null);
        return;
      }
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setSelectionState(null);
        return;
      }
      const text = sel.toString().trim();
      if (text.length < 2) {
        setSelectionState(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const common = range.commonAncestorContainer;
      if (!container.contains(common)) {
        setSelectionState(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setSelectionState(null);
        return;
      }
      const clampedLeft = Math.max(120, Math.min(window.innerWidth - 140, rect.left + rect.width / 2));
      const clampedTop = Math.max(48, rect.top - 8);
      setSelectionState({ text, top: clampedTop, left: clampedLeft });
    };

    const handleMouseUp = () => {
      requestAnimationFrame(syncSelection);
    };

    const handleKeyUp = () => {
      requestAnimationFrame(syncSelection);
    };

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-testid="chat-selection-popover"]')) return;
      setSelectionState(null);
    };

    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('keyup', handleKeyUp);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('keyup', handleKeyUp);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [containerRef]);

  if (!selectionState) return null;

  const handleAddToChat = () => {
    const quoted = selectionState.text
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');
    injectComposerContext(`${quoted}\n\n`);
    window.getSelection()?.removeAllRanges();
    setSelectionState(null);
  };

  const handleAskInSideChat = () => {
    const quoted = selectionState.text;
    $activeSideQuery.set({
      id: `side-${Date.now()}`,
      prompt: `Explain and expand on:\n\n> ${quoted}`,
      context: quoted,
      createdAt: Date.now(),
    });
    injectComposerContext(`> ${quoted}\n\n`);
    openRightPaneTab('studio');
    window.getSelection()?.removeAllRanges();
    setSelectionState(null);
  };

  const handleCopy = () => {
    void navigator.clipboard?.writeText(selectionState.text);
    window.getSelection()?.removeAllRanges();
    setSelectionState(null);
  };

  return (
    <div
      data-testid="chat-selection-popover"
      role="toolbar"
      aria-label={t('workspace.sideChat.hint')}
      style={{ top: selectionState.top, left: selectionState.left }}
      className="fixed -translate-x-1/2 -translate-y-full z-50 flex items-center gap-0.5 rounded-lg border border-zv-line bg-zv-surface/95 backdrop-blur-md px-1 py-1 shadow-zv-xl text-[11.5px] text-zv-primary select-none animate-in fade-in zoom-in-95 duration-100"
    >
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleAddToChat}
        data-testid="chat-selection-add-to-chat"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-zv-hover transition-colors cursor-pointer font-medium whitespace-nowrap"
      >
        <IconMessagePlus size={13} className="text-zv-secondary" />
        <span>{t('workspace.sideChat.quote')}</span>
      </button>

      <span className="h-3.5 w-px bg-zv-line/80" />

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleAskInSideChat}
        data-testid="chat-selection-ask-side"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-zv-hover transition-colors cursor-pointer font-medium whitespace-nowrap"
      >
        <IconLayoutSidebarRight size={13} className="text-zv-secondary" />
        <span>{t('workspace.sideChat.hint')}</span>
      </button>

      <span className="h-3.5 w-px bg-zv-line/80" />

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleCopy}
        title={t('workspace.selection.copy')}
        aria-label={t('workspace.selection.copy')}
        className="inline-flex items-center justify-center p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <IconCopy size={13} />
      </button>
    </div>
  );
};
