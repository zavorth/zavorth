import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconBook,
  IconChevronRight,
  IconCode,
  IconDots,
  IconDownload,
  IconFileText,
  IconHistory,
  IconLayoutSidebar,
  IconPrinter,
} from '@tabler/icons-react';
import { useTranslator, useToast } from '@zavorth/ui';
import {
  exportResponseAsMarkdown,
  exportResponseAsPrintPdf,
  openResponseInStudio,
} from '../../../core/session/responseEditorialExport';
import {
  $activeCodexId,
  $codices,
  addSourceToCodex,
} from '../../../store/codex';
import { openSurface } from '../../../core/shell/SurfaceBus';

export interface MessageMoreMenuProps {
  readonly content: string;
  readonly sessionTitle?: string | undefined;
  readonly onRewind: () => void;
  /** Current raw-view state for this message. */
  readonly isRawView?: boolean | undefined;
  /** Toggles the exact-source view of the message. */
  readonly onToggleRawView?: (() => void) | undefined;
}

const MENU_WIDTH = 196;
const VIEWPORT_MARGIN = 12;

/**
 * Minimal, focused `...` portal menu for per-message actions:
 * Rewind, Save to Codex, and Export (expandable).
 */
export const MessageMoreMenu: React.FC<MessageMoreMenuProps> = ({
  content,
  sessionTitle,
  onRewind,
  isRawView = false,
  onToggleRawView,
}) => {
  const t = useTranslator();
  const toast = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [isExportExpanded, setIsExportExpanded] = useState(false);
  const [pos, setPos] = useState<{ readonly top: number; readonly left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setIsExportExpanded(false);
      return;
    }
    const updatePosition = () => {
      const btn = btnRef.current;
      if (!btn || typeof window === 'undefined') return;
      const rect = btn.getBoundingClientRect();
      const left = Math.min(
        Math.max(VIEWPORT_MARGIN, rect.left),
        Math.max(VIEWPORT_MARGIN, window.innerWidth - MENU_WIDTH - VIEWPORT_MARGIN),
      );
      const estimatedHeight = isExportExpanded ? 200 : 114;
      const opensBelow = rect.bottom + estimatedHeight + VIEWPORT_MARGIN <= window.innerHeight;
      const top = opensBelow
        ? rect.bottom + 6
        : Math.max(VIEWPORT_MARGIN, rect.top - estimatedHeight - 6);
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
  }, [isExportExpanded, isOpen]);

  const handleSaveToCodex = async () => {
    setIsOpen(false);
    const activeCodexId = $activeCodexId.get() ?? $codices.get()[0]?.id ?? null;
    if (!activeCodexId) {
      openSurface('codex');
      return;
    }
    try {
      const title = sessionTitle?.trim() || 'Chat Note';
      await addSourceToCodex(activeCodexId, {
        title,
        originalFilename: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'note'}.md`,
        mimeType: 'text/markdown',
        content,
      });
      toast.success(t('action.save'));
    } catch {
      openSurface('codex');
    }
  };

  const itemClass =
    'w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] leading-snug text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer whitespace-nowrap';
  const subItemClass =
    'w-full flex items-center gap-2 rounded-md pl-7 pr-2.5 py-1 text-left text-[11.5px] text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer whitespace-nowrap';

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
            style={{ top: `${pos.top}px`, left: `${pos.left}px`, width: `${MENU_WIDTH}px` }}
            className="fixed z-[115] rounded-xl border border-zv-line-subtle bg-zv-surface/98 backdrop-blur-md p-1 shadow-zv-xl flex flex-col gap-0.5 font-sans"
          >
            {onToggleRawView && (
              <button
                type="button"
                data-testid="chat-msg-action-raw"
                aria-pressed={isRawView}
                onClick={() => {
                  setIsOpen(false);
                  onToggleRawView();
                }}
                className={itemClass}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <IconCode size={13.5} stroke={1.6} className="text-zv-muted shrink-0" />
                  <span className="truncate">{t('chat.code.raw')}</span>
                </span>
                {isRawView && <span className="size-1.5 rounded-full bg-zv-accent shrink-0" />}
              </button>
            )}

            <button
              type="button"
              data-testid="chat-msg-action-rewind"
              onClick={() => {
                setIsOpen(false);
                onRewind();
              }}
              className={itemClass}
            >
              <span className="flex items-center gap-2 min-w-0">
                <IconHistory size={13.5} stroke={1.6} className="text-zv-muted shrink-0" />
                <span className="truncate">{t('rewind.openButton')}</span>
              </span>
            </button>

            <button
              type="button"
              data-testid="chat-msg-save-codex"
              onClick={() => void handleSaveToCodex()}
              className={itemClass}
            >
              <span className="flex items-center gap-2 min-w-0">
                <IconBook size={13.5} stroke={1.6} className="text-zv-muted shrink-0" />
                <span className="truncate">{t('sidebar.codex')}</span>
              </span>
            </button>

            <button
              type="button"
              data-testid="chat-msg-export-group"
              onClick={() => setIsExportExpanded((prev) => !prev)}
              className={itemClass}
            >
              <span className="flex items-center gap-2 min-w-0">
                <IconDownload size={13.5} stroke={1.6} className="text-zv-muted shrink-0" />
                <span className="truncate">{t('chat.embed.tableExportCsv')}</span>
              </span>
              <IconChevronRight
                size={12}
                className={`text-zv-muted shrink-0 transition-transform duration-150 ${
                  isExportExpanded ? 'rotate-90' : ''
                }`}
              />
            </button>

            {isExportExpanded && (
              <div className="flex flex-col gap-0.5 pb-0.5" data-testid="chat-msg-export-submenu">
                <button
                  type="button"
                  data-testid="chat-msg-export-md"
                  onClick={() => {
                    setIsOpen(false);
                    exportResponseAsMarkdown(content, sessionTitle);
                  }}
                  className={subItemClass}
                >
                  <IconFileText size={12.5} stroke={1.6} className="text-zv-muted shrink-0" />
                  <span>Markdown (.md)</span>
                </button>
                <button
                  type="button"
                  data-testid="chat-msg-export-pdf"
                  onClick={() => {
                    setIsOpen(false);
                    exportResponseAsPrintPdf(content, sessionTitle);
                  }}
                  className={subItemClass}
                >
                  <IconPrinter size={12.5} stroke={1.6} className="text-zv-muted shrink-0" />
                  <span>PDF / Print</span>
                </button>
                <button
                  type="button"
                  data-testid="chat-msg-open-studio"
                  onClick={() => {
                    setIsOpen(false);
                    openResponseInStudio(content, sessionTitle);
                  }}
                  className={subItemClass}
                >
                  <IconLayoutSidebar size={12.5} stroke={1.6} className="text-zv-muted shrink-0" />
                  <span>{t('chat.diff.openInStudio')}</span>
                </button>
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
};
