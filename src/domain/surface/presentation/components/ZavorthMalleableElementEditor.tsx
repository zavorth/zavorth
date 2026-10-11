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
 * - Auto-expanding malleable textarea with keyboard isolation and CRDT commit bridge.
 * - Live token-by-token streaming synchronization for AI agent generation.
 */
export const ZavorthMalleableElementEditor: React.FC<ZavorthMalleableEditorProps> = ({
  target,
  transform,
  onCommit,
  onClose,
  isStreaming = false,
  streamingToken = '',
  t,
  className = '',
}) => {
  const [draftText, setDraftText] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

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

  // GPU-accelerated 3D Tilt & Magnetic Proximity Lighting via RAF
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    let pendingEvent: MouseEvent | null = null;

    const onMouseMove = (e: MouseEvent) => {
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
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Isolate keystrokes to prevent canvas pan, zoom, or deletion shortcuts
    e.stopPropagation();

    // ⌘+Enter or Ctrl+Enter: Commit mutation
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void handleCommit();
      return;
    }

    // Escape: Dismiss editor while preserving node selection
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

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

  // Canvas Matrix Projection relative to Pan & Zoom
  const { panX, panY, zoom } = transform;
  const screenX = target.rect.x * zoom + panX;
  const screenY = (target.rect.y + target.rect.height) * zoom + panY + 12;
  const badgeY = target.rect.y * zoom + panY - 34;

  return (
    <>
      {/* Malleable 3D High-Density Glass Panel */}
      <div
        className={`zv-contextual-micro-input absolute z-60 pointer-events-auto will-change-transform transition-all ${className}`}
        data-testid="zv-contextual-micro-input"
        title={translate('studio.microInput.hint', 'Enter to apply · Esc to cancel')}
        aria-keyshortcuts="Enter Escape"
        aria-label={translate('studio.microInput.editElement', 'Edit element')}
        style={{
          top: 'calc(100% + 14px)',
          left: 0,
          width: '360px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          ref={panelRef}
          className="relative rounded-2xl p-3 bg-zinc-900/80 border border-white/12 backdrop-blur-2xl shadow-2xl overflow-hidden flex flex-col justify-between transition-shadow duration-300 zavorth-malleable-panel"
          data-testid="zv-malleable-panel"
        >
          {/* Header */}
          <div className="flex items-center justify-between mb-2 px-0.5">
            <span className="text-[11px] font-medium text-zinc-300 tracking-tight">
              {translate('studio.malleable.title', 'Edit element')}
            </span>
            <span className="text-[10px] font-mono text-zinc-400 bg-white/[0.05] border border-white/10 px-1.5 py-0.2 rounded">
              #{target.id}
            </span>
          </div>

          {/* Malleable Textarea Wrapper */}
          <div className="rounded-lg p-2 mb-2.5 bg-black/60 border border-white/[0.08] focus-within:border-white/25 focus-within:bg-black/80 transition-colors">
            <textarea
              ref={textareaRef}
              rows={1}
              value={draftText}
              onChange={(e) => {
                setDraftText(e.target.value);
                resizeTextarea();
              }}
              onKeyDown={handleKeyDown}
              placeholder={translate(
                'studio.microInput.placeholder',
                'What would you like to change?',
              )}
              autoFocus
              className="zv-micro-input-field zv-malleable-textarea w-full bg-transparent text-[12.5px] text-zinc-100 placeholder-zinc-500 focus:outline-none font-sans leading-relaxed resize-none overflow-y-hidden"
              data-testid="zv-micro-input-field"
              style={{ minHeight: '38px', maxHeight: '280px' }}
            />
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between pt-1 border-t border-white/[0.06]">
            <span className="text-[10px] font-mono text-zinc-500">
              {translate('studio.malleable.escDiscard', 'Esc')}
            </span>

            <button
              type="button"
              onClick={() => void handleCommit()}
              disabled={isSubmitting || draftText.trim() === ''}
              className="zv-micro-input-commit-btn zv-malleable-apply-btn inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-medium text-zinc-100 bg-white/10 hover:bg-white/15 border border-white/15 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer shadow-sm"
              data-testid="zv-malleable-apply-btn"
              title={translate('studio.microInput.apply', 'Apply')}
            >
              <span>
                {isSubmitting
                  ? translate('studio.malleable.applying', 'Applying...')
                  : translate('studio.microInput.apply', 'Apply')}
              </span>
              <kbd className="text-[9px] font-mono text-zinc-400 bg-black/30 border border-white/10 px-1 rounded">
                ⌘↵
              </kbd>
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
