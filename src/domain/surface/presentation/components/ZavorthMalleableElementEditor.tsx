import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

export interface CanvasTransformMatrix {
  panX: number;
  panY: number;
  zoom: number;
}

export interface SelectedNodeTarget {
  id: string;
  label: string;
  dimensions: string;
  initialValue: string;
  rect: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface ZavorthMalleableEditorProps {
  target: SelectedNodeTarget | null;
  transform: CanvasTransformMatrix;
  onCommit: (nodeId: string, updatedText: string) => Promise<void> | void;
  onClose: () => void;
  onLiveChange?: (nodeId: string, updatedText: string) => void;
  isStreaming?: boolean;
  streamingToken?: string;
  t?: (key: string, fallback: string) => string;
  className?: string;
}

/**
 * ZavorthMalleableElementEditor
 *
 * High-Density 3D Parallax & Magnetic Proximity Glass Panel:
 * - GPU-composited translate3d projection matrix relative to Canvas pan & zoom.
 * - RequestAnimationFrame throttled 3D tilt and proximity spotlight (Zero Layout Thrashing).
 * - Auto-expanding malleable textarea with live WYSIWYG canvas updates (PowerPoint style).
 * - Live token-by-token streaming synchronization for AI agent generation.
 */
export const ZavorthMalleableElementEditor: React.FC<ZavorthMalleableEditorProps> = ({
  target,
  transform,
  onCommit,
  onClose,
  onLiveChange,
  isStreaming = false,
  streamingToken = '',
  t,
  className = '',
}) => {
  const [draftText, setDraftText] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Fluid Dragging and Resizing State (Codex Floating Canvas Standard)
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [cardSize, setCardSize] = useState<{ width: number; height: number }>({ width: 440, height: 180 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isResizing, setIsResizing] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const rafTiltRef = useRef<number | null>(null);

  const translate = useCallback(
    (key: string, fallback: string): string => {
      return t ? t(key, fallback) : fallback;
    },
    [t],
  );

  // Synchronize initial draft text when selected target changes
  useEffect(() => {
    if (target) {
      setDraftText(target.initialValue);
    }
  }, [target?.id, target?.initialValue]);

  // Synchronize dynamic AI token streaming into draft editor
  useEffect(() => {
    if (isStreaming && streamingToken) {
      setDraftText((prev) => prev + streamingToken);
    }
  }, [isStreaming, streamingToken]);

  // Throttled auto-expand calculation
  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const computedHeight = Math.min(320, Math.max(38, el.scrollHeight));
    el.style.height = `${computedHeight}px`;
  }, []);

  useLayoutEffect(() => {
    resizeTextarea();
  }, [draftText, resizeTextarea]);

  // High-performance Dragging handler: Direct GPU transform via RAF, zero React churn
  const handleDragStart = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const targetElem = e.target as HTMLElement;
      if (targetElem.closest('button') || targetElem.closest('textarea') || targetElem.closest('input')) return;

      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const initialOffsetX = dragOffset.x;
      const initialOffsetY = dragOffset.y;
      let currentX = initialOffsetX;
      let currentY = initialOffsetY;
      let rafId: number | null = null;

      setIsDragging(true);

      const onMouseMove = (moveEvent: MouseEvent) => {
        currentX = initialOffsetX + (moveEvent.clientX - startX);
        currentY = initialOffsetY + (moveEvent.clientY - startY);

        if (rafId === null) {
          rafId = requestAnimationFrame(() => {
            if (containerRef.current) {
              containerRef.current.style.transform = `translate3d(${currentX}px, ${currentY}px, 0)`;
            }
            rafId = null;
          });
        }
      };

      const onMouseUp = () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        setIsDragging(false);
        setDragOffset({ x: currentX, y: currentY });
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [dragOffset],
  );

  // High-performance Resizing handler: Direct layout adjustment via RAF, single state commit
  const handleResizeStart = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const initialWidth = cardSize.width;
      const initialHeight = cardSize.height;
      let curWidth = initialWidth;
      let curHeight = initialHeight;
      let rafId: number | null = null;

      setIsResizing(true);

      const onMouseMove = (moveEvent: MouseEvent) => {
        const dw = moveEvent.clientX - startX;
        const dh = moveEvent.clientY - startY;
        curWidth = Math.max(340, Math.min(760, initialWidth + dw));
        curHeight = Math.max(150, Math.min(520, initialHeight + dh));

        if (rafId === null) {
          rafId = requestAnimationFrame(() => {
            if (containerRef.current) {
              containerRef.current.style.width = `${curWidth}px`;
            }
            if (panelRef.current) {
              panelRef.current.style.minHeight = `${curHeight}px`;
            }
            if (textareaRef.current) {
              textareaRef.current.style.maxHeight = `${Math.max(120, curHeight - 90)}px`;
            }
            rafId = null;
          });
        }
      };

      const onMouseUp = () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        setIsResizing(false);
        setCardSize({ width: curWidth, height: curHeight });
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [cardSize],
  );

  // GPU-accelerated 3D Tilt & Magnetic Proximity Lighting via RAF
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    let pendingEvent: MouseEvent | null = null;

    const onMouseMove = (e: MouseEvent) => {
      if (isDragging || isResizing) return;
      pendingEvent = e;
      if (rafTiltRef.current !== null) return;

      rafTiltRef.current = requestAnimationFrame(() => {
        if (!panel || !pendingEvent) {
          rafTiltRef.current = null;
          return;
        }

        const rect = panel.getBoundingClientRect();
        const cardX = pendingEvent.clientX - rect.left;
        const cardY = pendingEvent.clientY - rect.top;

        // Subtle tilt constraint (±4 degrees for sober engineering precision)
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        const tiltX = Math.max(-4, Math.min(4, (cardY - centerY) / 25));
        const tiltY = Math.max(-4, Math.min(4, -(cardX - centerX) / 25));

        panel.style.setProperty('--card-mouse-x', `${cardX}px`);
        panel.style.setProperty('--card-mouse-y', `${cardY}px`);
        panel.style.setProperty('--card-tilt-x', `${tiltX.toFixed(2)}deg`);
        panel.style.setProperty('--card-tilt-y', `${tiltY.toFixed(2)}deg`);

        rafTiltRef.current = null;
      });
    };

    const onMouseLeave = () => {
      if (panel) {
        panel.style.setProperty('--card-tilt-x', '0deg');
        panel.style.setProperty('--card-tilt-y', '0deg');
      }
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    panel.addEventListener('mouseleave', onMouseLeave);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      panel.removeEventListener('mouseleave', onMouseLeave);
      if (rafTiltRef.current) cancelAnimationFrame(rafTiltRef.current);
    };
  }, [isDragging, isResizing]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Isolate keystrokes to prevent canvas pan, zoom, or deletion shortcuts
    e.stopPropagation();

    // ⌘+Enter or Ctrl+Enter: Commit mutation
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void handleCommit();
      return;
    }

    // Escape: Dismiss editor while reverting live preview and preserving node selection
    if (e.key === 'Escape') {
      e.preventDefault();
      handleCancel();
    }
  };

  const handleCancel = useCallback(() => {
    if (onLiveChange && target) {
      onLiveChange(target.id, target.initialValue);
    }
    onClose();
  }, [onClose, onLiveChange, target]);

  const handleCommit = async () => {
    if (!target || isSubmitting) return;
    try {
      setIsSubmitting(true);
      await onCommit(target.id, draftText);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!target) return null;

  return (
    <>
      {/* Malleable 3D High-Density Glass Panel (Draggable & Resizable) */}
      <div
        ref={containerRef}
        className={`zv-contextual-micro-input absolute z-60 pointer-events-auto will-change-transform ${className}`}
        data-testid="zv-contextual-micro-input"
        title={translate('studio.microInput.hint', 'Enter para confirmar · Esc para cancelar')}
        aria-keyshortcuts="Enter Escape"
        aria-label={translate('studio.microInput.editElement', 'Edit element')}
        style={{
          top: 'calc(100% + 12px)',
          left: 0,
          width: `${cardSize.width}px`,
          transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
          transition: isDragging || isResizing ? 'none' : 'transform 0.08s ease-out',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          ref={panelRef}
          className={`malleable-glass-panel glass-grain zavorth-malleable-panel w-full relative rounded-2xl p-4 bg-zinc-900/80 border border-white/12 backdrop-blur-2xl shadow-2xl overflow-hidden flex flex-col justify-between transition-shadow duration-300 ${
            isDragging ? 'cursor-grabbing shadow-[0_25px_60px_rgba(0,0,0,0.85)]' : ''
          }`}
          data-testid="zv-malleable-panel"
          style={{ minHeight: `${cardSize.height}px` }}
        >
          {/* Ambient Decorative Halo */}
          <div className="absolute -top-10 -right-10 w-28 h-28 bg-white/5 rounded-full blur-2xl pointer-events-none" />

          {/* Header (Drag Handle) */}
          <div
            className="zv-malleable-drag-header flex items-center justify-between mb-2.5 px-0.5 cursor-grab active:cursor-grabbing select-none group"
            onMouseDown={handleDragStart}
            title={translate('studio.malleable.dragHint', 'Arraste para reposicionar')}
            data-testid="zv-malleable-drag-header"
          >
            <div className="flex items-center gap-2">
              <span
                className="text-zinc-500 group-hover:text-zinc-300 transition-colors text-[11px] leading-none select-none tracking-tighter"
                aria-hidden="true"
              >
                ⠿
              </span>
              <span className="text-xs font-semibold text-white/90 tracking-tight">
                {translate('studio.malleable.title', translate('studio.microInput.title', 'Editar elemento'))}
              </span>
            </div>
            <span className="text-[10px] font-mono text-zinc-400 bg-white/[0.08] border border-white/10 px-2.5 py-0.5 rounded-full select-none">
              {target.label}
            </span>
          </div>

          {/* Malleable Textarea Wrapper */}
          <div className="malleable-input-wrapper rounded-xl p-2.5 mb-3 bg-black/60 border border-white/[0.08] focus-within:border-white/25 focus-within:bg-black/80 transition-colors flex-1 flex flex-col">
            <textarea
              ref={textareaRef}
              rows={1}
              value={draftText}
              onChange={(e) => {
                const newText = e.target.value;
                setDraftText(newText);
                resizeTextarea();
                if (onLiveChange && target) {
                  onLiveChange(target.id, newText);
                }
              }}
              onKeyDown={handleKeyDown}
              placeholder={translate(
                'studio.microInput.placeholder',
                'What would you like to change?',
              )}
              autoFocus
              className="auto-expand-textarea zv-micro-input-field zv-malleable-textarea w-full bg-transparent text-xs text-white placeholder-zinc-500 focus:outline-none font-sans leading-relaxed resize-none overflow-y-hidden"
              data-testid="zv-micro-input-field"
              style={{
                minHeight: '44px',
                maxHeight: `${Math.max(120, cardSize.height - 90)}px`,
              }}
            />
          </div>

          {/* Footer Action */}
          <div className="flex items-center justify-end pt-1">
            <span className="sr-only">
              {translate('studio.malleable.escDiscard', 'Esc')}
            </span>

            <button
              type="button"
              onClick={() => void handleCommit()}
              disabled={isSubmitting || draftText.trim() === ''}
              className="btn-glass zv-micro-input-commit-btn zv-malleable-apply-btn px-4 py-1.5 rounded-lg font-medium text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              data-testid="zv-malleable-apply-btn"
              title={translate('studio.microInput.apply', 'Apply')}
            >
              <span>
                {isSubmitting
                  ? translate('studio.malleable.applying', 'Applying...')
                  : translate('studio.microInput.apply', 'Apply')}
              </span>
              <kbd className="text-[9px] font-mono opacity-60 bg-black/10 px-1 rounded">
                ⌘↵
              </kbd>
            </button>
          </div>

          {/* Resize Grip Handle at Bottom Right */}
          <div
            className="zv-malleable-resize-handle absolute bottom-1.5 right-1.5 w-4 h-4 cursor-se-resize flex items-center justify-center text-zinc-500 hover:text-zinc-200 transition-colors select-none"
            onMouseDown={handleResizeStart}
            title={translate('studio.malleable.resizeHint', 'Redimensionar painel')}
            data-testid="zv-malleable-resize-handle"
          >
            <svg
              width="10"
              height="10"
              viewBox="0 0 10 10"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <line x1="8" y1="2" x2="2" y2="8" strokeOpacity="0.4" />
              <line x1="8" y1="5" x2="5" y2="8" strokeOpacity="0.65" />
              <line x1="8" y1="8" x2="8" y2="8" strokeOpacity="0.9" />
            </svg>
          </div>
        </div>
      </div>
    </>
  );
};
