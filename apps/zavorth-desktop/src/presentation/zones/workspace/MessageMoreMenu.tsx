import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconDots,
  IconFileText,
  IconHistory,
  IconLayoutColumns,
  IconLayoutSidebar,
  IconListNumbers,
  IconMinimize,
  IconPrinter,
  IconSparkles,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  buildResponseDensityPrompt,
  exportResponseAsMarkdown,
  exportResponseAsPrintPdf,
  openResponseInStudio,
  type ResponseDensityMode,
} from '../../../core/session/responseEditorialExport';

export interface MessageMoreMenuProps {
  readonly content: string;
  readonly sessionTitle?: string | undefined;
  readonly onRewind: () => void;
  readonly onSecondOpinion: () => void;
  readonly onApplyDensity?: ((prompt: string) => void) | undefined;
}

/**
 * Compact portal-rendered `...` menu for secondary assistant message actions
 * (Rewind, Split Comparison, Editorial Export, Open in Studio, Density Lens).
 */
export const MessageMoreMenu: React.FC<MessageMoreMenuProps> = ({
  content,
  sessionTitle,
  onRewind,
  onSecondOpinion,
  onApplyDensity,
}) => {
  const t = useTranslator();
  const [isOpen, setIsOpen] = useState(false);
  const [pos, setPos] = useState<{ readonly top: number; readonly left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const btn = btnRef.current;
      if (!btn || typeof window === 'undefined') return;
      const rect = btn.getBoundingClientRect();
      const menuWidth = 224;
      const menuHeight = 250;
      const margin = 10;
      const left = Math.min(
        Math.max(margin, rect.left),
        Math.max(margin, window.innerWidth - menuWidth - margin),
      );
      const top =
        rect.top > menuHeight + margin
          ? rect.top - menuHeight - 6
          : Math.min(window.innerHeight - menuHeight - margin, rect.bottom + 6);
      setPos({ top, left });
    };
    updatePosition();

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        btnRef.current &&
        !btnRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleDensity = (mode: ResponseDensityMode) => {
    setIsOpen(false);
    onApplyDensity?.(buildResponseDensityPrompt(mode, content));
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-testid="chat-msg-more-btn"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={t('chat.selection.moreActions')}
        title={t('chat.selection.moreActions')}
        className="p-0.5 hover:text-zv-primary transition-colors cursor-pointer"
      >
        <IconDots size={12} />
      </button>

      {isOpen &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            data-testid="chat-msg-more-menu"
            style={{ top: `${pos.top}px`, left: `${pos.left}px` }}
            className="fixed z-[115] w-56 rounded-xl border border-zv-line bg-zv-surface/95 backdrop-blur-md p-1 shadow-zv-xl flex flex-col gap-0.5 text-[11.5px] font-sans"
          >
            <button
              type="button"
              data-testid="chat-msg-action-rewind"
              onClick={() => {
                setIsOpen(false);
                onRewind();
              }}
              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <IconHistory size={13} className="text-zv-muted shrink-0" />
              <span className="truncate">{t('rewind.openButton')}</span>
            </button>
            <button
              type="button"
              data-testid="chat-action-second-opinion"
              onClick={() => {
                setIsOpen(false);
                onSecondOpinion();
              }}
              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <IconLayoutColumns size={13} className="text-zv-muted shrink-0" />
              <span className="truncate">{t('commandPalette.action.toggleSplit')}</span>
            </button>

            <div className="my-0.5 border-t border-zv-line-subtle/70" />

            <button
              type="button"
              data-testid="chat-msg-export-md"
              onClick={() => {
                setIsOpen(false);
                exportResponseAsMarkdown(content, sessionTitle);
              }}
              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <IconFileText size={13} className="text-zv-muted shrink-0" />
              <span className="truncate">{t('chat.export.markdown')}</span>
            </button>
            <button
              type="button"
              data-testid="chat-msg-export-pdf"
              onClick={() => {
                setIsOpen(false);
                exportResponseAsPrintPdf(content, sessionTitle);
              }}
              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <IconPrinter size={13} className="text-zv-muted shrink-0" />
              <span className="truncate">PDF / Print</span>
            </button>
            <button
              type="button"
              data-testid="chat-msg-open-studio"
              onClick={() => {
                setIsOpen(false);
                openResponseInStudio(content, sessionTitle);
              }}
              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <IconLayoutSidebar size={13} className="text-zv-muted shrink-0" />
              <span className="truncate">{t('chat.diff.openInStudio')}</span>
            </button>

            {onApplyDensity && (
              <>
                <div className="my-0.5 border-t border-zv-line-subtle/70" />
                <div className="flex items-center gap-1 px-1 py-0.5" data-testid="chat-msg-density-row">
                  <button
                    type="button"
                    data-testid="chat-msg-density-shorter"
                    onClick={() => handleDensity('shorter')}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[10.5px] text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    <IconMinimize size={11} />
                    <span>{t('island.mode.compact')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="chat-msg-density-simpler"
                    onClick={() => handleDensity('simpler')}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[10.5px] text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    <IconSparkles size={11} />
                    <span>{t('settings.general.interfaceMode.simple')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="chat-msg-density-steps"
                    onClick={() => handleDensity('steps')}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[10.5px] text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    <IconListNumbers size={11} />
                    <span>1-2-3</span>
                  </button>
                </div>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
};
