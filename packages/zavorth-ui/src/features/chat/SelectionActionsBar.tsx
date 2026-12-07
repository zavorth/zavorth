import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';

export interface SelectionRectLike {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

export interface SelectionViewportLike {
  readonly width: number;
  readonly height: number;
}

export interface SelectionBarPosition {
  readonly left: number;
  readonly top: number;
  readonly placement: 'above' | 'below';
}

export interface ActiveMessageSelection {
  readonly messageId: string;
  readonly selectedText: string;
  readonly range: Range;
  readonly rect: SelectionRectLike;
}

export type SelectionPresetKind = 'explain' | 'improve' | 'shorten' | 'tone' | 'grammar';

export interface SelectionActionSubmission {
  readonly messageId: string;
  readonly selectedText: string;
  readonly instruction: string;
  readonly preset?: SelectionPresetKind | undefined;
}

export interface SelectionActionsBarProps {
  readonly containerRef: React.RefObject<HTMLElement | null>;
  readonly onSubmitInstruction: (submission: SelectionActionSubmission) => void | Promise<void>;
  readonly onQuote?: ((selection: { messageId: string; selectedText: string }) => void) | undefined;
  readonly onBranch?: ((selection: { messageId: string; selectedText: string }) => void) | undefined;
}

const VIEWPORT_MARGIN = 12;
const BAR_GAP = 8;
const DEFAULT_BAR_WIDTH = 360;
const DEFAULT_BAR_HEIGHT = 40;
const HIGHLIGHT_NAME = 'zavorth-message-selection';
const INTERACTIVE_SELECTOR = 'a, button, input, textarea, select, [role="button"]';

export function computeSelectionBarPosition(
  rect: SelectionRectLike,
  viewport: SelectionViewportLike,
  barSize: { readonly width: number; readonly height: number } = {
    width: DEFAULT_BAR_WIDTH,
    height: DEFAULT_BAR_HEIGHT,
  },
): SelectionBarPosition {
  const centerX = rect.left + rect.width / 2;
  const maxLeft = Math.max(VIEWPORT_MARGIN, viewport.width - barSize.width - VIEWPORT_MARGIN);
  const left = Math.min(maxLeft, Math.max(VIEWPORT_MARGIN, centerX - barSize.width / 2));

  const belowTop = rect.bottom + BAR_GAP;
  const overflowsBottom = belowTop + barSize.height + VIEWPORT_MARGIN > viewport.height;
  if (overflowsBottom && rect.top - BAR_GAP - barSize.height >= VIEWPORT_MARGIN) {
    return {
      left: Math.round(left),
      top: Math.round(rect.top - BAR_GAP - barSize.height),
      placement: 'above',
    };
  }

  const clampedBelow = Math.min(
    Math.max(VIEWPORT_MARGIN, viewport.height - barSize.height - VIEWPORT_MARGIN),
    Math.max(VIEWPORT_MARGIN, belowTop),
  );
  return {
    left: Math.round(left),
    top: Math.round(clampedBelow),
    placement: 'below',
  };
}

function findMessageHost(node: Node | null): HTMLElement | null {
  const element = node instanceof HTMLElement ? node : node?.parentElement ?? null;
  return element?.closest<HTMLElement>('[data-selection-message-id]') ?? null;
}

function isInsideInteractiveElement(node: Node | null, host: HTMLElement): boolean {
  const element = node instanceof HTMLElement ? node : node?.parentElement ?? null;
  if (!element) return false;
  const match = element.closest(INTERACTIVE_SELECTOR);
  return Boolean(match && host.contains(match));
}

function applyCustomHighlight(range: Range | null): void {
  if (typeof globalThis === 'undefined' || !('CSS' in globalThis)) {
    return;
  }
  const cssObj = globalThis.CSS as unknown as {
    highlights?: { set: (name: string, h: unknown) => void; delete: (name: string) => void };
  };
  const HighlightCtor = (globalThis as unknown as { Highlight?: new (r: Range) => unknown }).Highlight;
  if (!cssObj?.highlights || !HighlightCtor) {
    return;
  }
  if (!range) {
    cssObj.highlights.delete(HIGHLIGHT_NAME);
    return;
  }
  cssObj.highlights.set(HIGHLIGHT_NAME, new HighlightCtor(range));
}

export function resolveActiveSelectionInContainer(
  container: HTMLElement | null,
): ActiveMessageSelection | null {
  if (!container || typeof window === 'undefined') {
    return null;
  }
  const selection = window.getSelection();
  if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) {
    return null;
  }
  const range = selection.getRangeAt(0);
  const startHost = findMessageHost(range.startContainer);
  const endHost = findMessageHost(range.endContainer);
  if (!startHost || startHost !== endHost || !container.contains(startHost)) {
    return null;
  }
  if (
    isInsideInteractiveElement(range.startContainer, startHost) ||
    isInsideInteractiveElement(range.endContainer, endHost)
  ) {
    return null;
  }
  const messageId = startHost.dataset.selectionMessageId;
  const selectedText = selection.toString().trim();
  if (!messageId || !selectedText) {
    return null;
  }
  const rect = typeof range.getBoundingClientRect === 'function'
    ? range.getBoundingClientRect()
    : { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
  if (rect.width === 0 && rect.height === 0) {
    return null;
  }
  return {
    messageId,
    selectedText,
    range: range.cloneRange(),
    rect: {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    },
  };
}

export const SelectionActionsBar: React.FC<SelectionActionsBarProps> = ({
  containerRef,
  onSubmitInstruction,
  onQuote,
  onBranch,
}) => {
  const t = useTranslator();
  const barRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [active, setActive] = useState<ActiveMessageSelection | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [customPrompt, setCustomPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [position, setPosition] = useState<SelectionBarPosition>({
    left: VIEWPORT_MARGIN,
    top: VIEWPORT_MARGIN,
    placement: 'below',
  });

  const dismiss = useCallback(() => {
    setActive(null);
    setExpanded(false);
    setCustomPrompt('');
    applyCustomHighlight(null);
  }, []);

  const updatePosition = useCallback((selection: ActiveMessageSelection) => {
    if (typeof window === 'undefined') return;
    const rect =
      typeof selection.range.getBoundingClientRect === 'function'
        ? selection.range.getBoundingClientRect()
        : selection.rect;
    const measured = barRef.current?.getBoundingClientRect();
    const next = computeSelectionBarPosition(
      rect.width > 0 || rect.height > 0 ? rect : selection.rect,
      { width: window.innerWidth, height: window.innerHeight },
      measured && measured.width > 0
        ? { width: measured.width, height: measured.height }
        : undefined,
    );
    setPosition(next);
  }, []);

  const syncFromWindowSelection = useCallback(() => {
    const resolved = resolveActiveSelectionInContainer(containerRef.current);
    if (!resolved) {
      return;
    }
    applyCustomHighlight(resolved.range);
    setActive(resolved);
    setExpanded(false);
    updatePosition(resolved);
  }, [containerRef, updatePosition]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handlePointerUp = () => {
      requestAnimationFrame(syncFromWindowSelection);
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (barRef.current && event.target instanceof Node && barRef.current.contains(event.target)) {
        return;
      }
      if (active) {
        dismiss();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && active) {
        event.preventDefault();
        dismiss();
        return;
      }
      if (
        active &&
        onQuote &&
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key === '.'
      ) {
        event.preventDefault();
        onQuote({ messageId: active.messageId, selectedText: active.selectedText });
        dismiss();
      }
    };

    const handleScrollOrResize = () => {
      if (active) {
        updatePosition(active);
      }
    };

    container.addEventListener('pointerup', handlePointerUp);
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleScrollOrResize);
    container.addEventListener('scroll', handleScrollOrResize, { passive: true });

    return () => {
      container.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScrollOrResize);
      container.removeEventListener('scroll', handleScrollOrResize);
      applyCustomHighlight(null);
    };
  }, [containerRef, active, dismiss, onQuote, syncFromWindowSelection, updatePosition]);

  useEffect(() => {
    if (active) {
      updatePosition(active);
    }
  }, [active, expanded, customPrompt, updatePosition]);

  const submitPreset = async (preset: SelectionPresetKind) => {
    if (!active || submitting) return;
    const instructionKey = `chat.selection.instruction.${preset}` as const;
    setSubmitting(true);
    try {
      await onSubmitInstruction({
        messageId: active.messageId,
        selectedText: active.selectedText,
        instruction: t(instructionKey),
        preset,
      });
      dismiss();
    } finally {
      setSubmitting(false);
    }
  };

  const submitCustom = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = customPrompt.trim();
    if (!active || !trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onSubmitInstruction({
        messageId: active.messageId,
        selectedText: active.selectedText,
        instruction: trimmed,
      });
      dismiss();
    } finally {
      setSubmitting(false);
    }
  };

  if (!active || typeof document === 'undefined') {
    return null;
  }

  const isTypingCustom = customPrompt.trim().length > 0;

  return createPortal(
    <div
      ref={barRef}
      role="toolbar"
      aria-label={t('chat.selection.moreActions')}
      data-testid="selection-actions-bar"
      data-placement={position.placement}
      style={{
        position: 'fixed',
        left: `${position.left}px`,
        top: `${position.top}px`,
        zIndex: 90,
      }}
      className="zv-animate-menu flex items-center gap-1 rounded-full bg-zv-raised border border-zv-line px-1.5 py-1 shadow-zv-md backdrop-blur-md text-[12px] text-zv-primary"
      onMouseDown={(event) => {
        if (event.target !== inputRef.current) {
          event.preventDefault();
        }
      }}
    >
      <form onSubmit={submitCustom} className="flex items-center gap-1">
        <input
          ref={inputRef}
          type="text"
          value={customPrompt}
          onChange={(event) => setCustomPrompt(event.target.value)}
          placeholder={t('chat.selection.describe')}
          aria-label={t('chat.selection.describe')}
          disabled={submitting}
          className="bg-transparent px-2 py-0.5 text-[12px] text-zv-primary placeholder:text-zv-muted focus:outline-none transition-all duration-150"
          style={{ width: expanded ? '0px' : isTypingCustom ? '200px' : '142px', padding: expanded ? '0px' : undefined }}
        />
        {isTypingCustom && (
          <button
            type="submit"
            disabled={submitting}
            title={t('chat.selection.send')}
            aria-label={t('chat.selection.send')}
            className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-zv-accent-solid text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
          >
            <Icon name="chrome.arrow-up" size={13} />
          </button>
        )}
      </form>

      {!isTypingCustom && (
        <>
          <span className="h-3.5 w-px bg-zv-line/70 mx-0.5" aria-hidden="true" />
          {onQuote && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                onQuote({ messageId: active.messageId, selectedText: active.selectedText });
                dismiss();
              }}
              className="px-2 py-0.5 rounded-full hover:bg-zv-hover text-zv-secondary hover:text-zv-primary font-medium cursor-pointer whitespace-nowrap"
            >
              {t('chat.selection.quote')}
            </button>
          )}
          {onBranch && (
            <button
              type="button"
              data-testid="selection-actions-branch"
              disabled={submitting}
              onClick={() => {
                onBranch({ messageId: active.messageId, selectedText: active.selectedText });
                dismiss();
              }}
              className="px-2 py-0.5 rounded-full hover:bg-zv-hover text-zv-secondary hover:text-zv-primary font-medium cursor-pointer whitespace-nowrap"
            >
              {t('chat.selection.branch')}
            </button>
          )}
          <button
            type="button"
            disabled={submitting}
            onClick={() => void submitPreset('explain')}
            className="px-2 py-0.5 rounded-full hover:bg-zv-hover text-zv-secondary hover:text-zv-primary font-medium cursor-pointer whitespace-nowrap"
          >
            {t('chat.selection.explain')}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void submitPreset('improve')}
            className="px-2 py-0.5 rounded-full hover:bg-zv-hover text-zv-secondary hover:text-zv-primary font-medium cursor-pointer whitespace-nowrap"
          >
            {t('chat.selection.improve')}
          </button>

          {expanded && (
            <div className="flex items-center gap-1 zv-animate-enter">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitPreset('shorten')}
                className="px-2 py-0.5 rounded-full hover:bg-zv-hover text-zv-secondary hover:text-zv-primary font-medium cursor-pointer whitespace-nowrap"
              >
                {t('chat.selection.shorten')}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitPreset('tone')}
                className="px-2 py-0.5 rounded-full hover:bg-zv-hover text-zv-secondary hover:text-zv-primary font-medium cursor-pointer whitespace-nowrap"
              >
                {t('chat.selection.tone')}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitPreset('grammar')}
                className="px-2 py-0.5 rounded-full hover:bg-zv-hover text-zv-secondary hover:text-zv-primary font-medium cursor-pointer whitespace-nowrap"
              >
                {t('chat.selection.grammar')}
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-label={t('chat.selection.moreActions')}
            data-testid="selection-actions-expand"
            className="inline-flex items-center justify-center w-6 h-6 rounded-full hover:bg-zv-hover text-zv-muted hover:text-zv-primary cursor-pointer"
          >
            <Icon name={expanded ? 'chrome.chevron-left' : 'chrome.chevron-right'} size={13} />
          </button>
        </>
      )}
    </div>,
    document.body,
  );
};
