'use client';

/**
 * WidgetDesignPins — the visual annotation pins layer, the technical
 * bounding box and the malleable element editor overlay of the Zavorth
 * Studio canvas, extracted verbatim from ZavorthControlCanvasPanel
 * (FASE 3). Client-pure presentation: data and callbacks arrive
 * exclusively via props; the panel owns ALL pin/selection state.
 */
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Loader2, Sparkles, Undo2 } from '@/shared/lib/icons';
import { CloseIcon } from './canvasStudioIcons.js';
import {
  ZavorthMalleableElementEditor,
} from '../../../../../../../domain/surface/presentation/components/ZavorthMalleableElementEditor.js';
import type {
  CanvasTransformMatrix,
  SelectedNodeTarget,
} from '../../../../../../../domain/surface/presentation/components/ZavorthMalleableElementEditor.js';
import type { ZavorthGhostCursorState } from '../ZavorthGhostCursor.js';
import type {
  CanvasDesignPin,
  CanvasInspectedElement,
} from './canvasPanelTypes.js';
import { clientLogger } from '@/shared/utils/clientLogger';

export interface WidgetDesignPinsProps {
  t: (key: string, fallback: string) => string;
  effectivePins: CanvasDesignPin[];
  pendingPin: { xPercent: number; yPercent: number; number: number } | null;
  pendingCommentText: string;
  selectedPinId: string | null;
  applyingPinId: string | null;
  effectiveInspectedElement: CanvasInspectedElement | null | undefined;
  isMicroInputOpen: boolean;
  selectedTarget: SelectedNodeTarget | null;
  transformMatrix: CanvasTransformMatrix;
  ghostCursor: ZavorthGhostCursorState | undefined;
  handleCreatePin: () => Promise<void> | void;
  handleApplyPin: (pinId: string) => Promise<void> | void;
  handleRevertPin: (pinId: string) => Promise<void> | void;
  handleDeletePin: (pinId: string) => Promise<void> | void;
  handleCommitMicroInput: (updatedText: string) => void;
  setSelectedPinId: (value: string | null) => void;
  setPendingPin: (value: CanvasDesignPin | null) => void;
  setPendingCommentText: (value: string) => void;
  setIsMicroInputOpen: (value: boolean) => void;
  setMicroInputText: (value: string) => void;
}
export function getFriendlyElementLabel(
  tag?: string,
  stableId?: string,
  t?: (key: string, fallback: string) => string,
): string {
  const normalizedTag = (tag || '').toLowerCase();
  if (normalizedTag === 'h1' || normalizedTag === 'h2' || normalizedTag === 'h3' || normalizedTag === 'h4' || normalizedTag === 'h5' || normalizedTag === 'h6') {
    return t ? t('studio.element.heading', 'Heading') : 'Heading';
  }
  if (normalizedTag === 'p') {
    return t ? t('studio.element.paragraph', 'Paragraph') : 'Paragraph';
  }
  if (normalizedTag === 'button') {
    return t ? t('studio.element.button', 'Button') : 'Button';
  }
  if (normalizedTag === 'img' || normalizedTag === 'image' || normalizedTag === 'svg') {
    return t ? t('studio.element.image', 'Image') : 'Image';
  }
  if (normalizedTag === 'a' || normalizedTag === 'span') {
    return t ? t('studio.element.text', 'Text') : 'Text';
  }
  if (normalizedTag === 'section' || normalizedTag === 'article' || normalizedTag === 'div') {
    return t ? t('studio.element.container', 'Container') : 'Container';
  }
  if (stableId) {
    const cleanId = stableId.replace(/^n_/, '').replace(/_/g, ' ');
    return cleanId.charAt(0).toUpperCase() + cleanId.slice(1);
  }
  return t ? t('studio.element.generic', 'Element') : 'Element';
}

export function WidgetDesignPins({
  t,
  effectivePins,
  pendingPin,
  pendingCommentText,
  selectedPinId,
  applyingPinId,
  effectiveInspectedElement,
  isMicroInputOpen,
  selectedTarget,
  transformMatrix,
  ghostCursor,
  handleCreatePin,
  handleApplyPin,
  handleRevertPin,
  handleDeletePin,
  handleCommitMicroInput,
  setSelectedPinId,
  setPendingPin,
  setPendingCommentText,
  setIsMicroInputOpen,
  setMicroInputText,
}: WidgetDesignPinsProps) {
  return (
    <div className="zv-design-pins-layer" aria-label="Visual Annotations">
      <AnimatePresence>
        {effectivePins.map((pin) => {
          const isSelected = selectedPinId === pin.id;
          const isPinApplying = applyingPinId === pin.id || pin.status === 'applying';
          const flipLeft = pin.xPercent > 65;
          return (
            <motion.div
              key={pin.id}
              className={`zv-design-pin-marker ${isSelected ? 'zv-design-pin-marker--selected' : ''} ${
                pin.status === 'applied' ? 'zv-design-pin-marker--applied' : ''
              }`}
              style={{ left: `${pin.xPercent}%`, top: `${pin.yPercent}%` }}
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 450, damping: 26 }}
              whileHover={{ scale: 1.15 }}
              whileTap={{ scale: 0.92 }}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedPinId(isSelected ? null : pin.id);
                setPendingPin(null);
              }}
              title={`Pin #${pin.number}: ${pin.body}`}
              data-pin-id={pin.id}
              data-pin-number={pin.number}
              data-pin-status={pin.status || 'open'}
            >
              <span className="zv-design-pin-badge">{pin.number}</span>
              <AnimatePresence>
                {isSelected && (
                  <motion.div
                    className={`zv-linear-comment-popover ${flipLeft ? 'zv-linear-comment-popover--flip-left' : ''}`}
                    initial={{ opacity: 0, scale: 0.94, y: -4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.94, y: -4 }}
                    transition={{ duration: 0.15, ease: 'easeOut' }}
                    onClick={(e) => e.stopPropagation()}
                    role="dialog"
                    aria-label={`Comment #${pin.number}`}
                  >
                    <header className="zv-popover-header">
                      <div className="zv-popover-meta">
                        <span className="zv-popover-pin-num">#{pin.number}</span>
                        <span className="zv-popover-author">{pin.author || 'Operator'}</span>
                        {pin.status === 'applied' && (
                          <span className="zv-popover-status-badge zv-popover-status-badge--applied" title={pin.diffSummary || 'Diff applied'}>
                            <CheckCircle2 size={11} strokeWidth={1.5} />
                            {pin.diffHash ? `patch ${pin.diffHash}` : 'applied'}
                          </span>
                        )}
                        {pin.status === 'reverted' && (
                          <span className="zv-popover-status-badge zv-popover-status-badge--reverted">
                            reverted
                          </span>
                        )}
                        {isPinApplying && (
                          <span className="zv-popover-status-badge zv-popover-status-badge--applying">
                            <Loader2 size={11} className="zv-spin" strokeWidth={1.5} />
                            synthesizing
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="zv-popover-close-btn"
                        onClick={() => setSelectedPinId(null)}
                        aria-label="Close comment"
                      >
                        <CloseIcon size={12} />
                      </button>
                    </header>

                    {(pin.targetComponent || pin.targetFile || pin.targetSelector) && (
                      <div className="zv-popover-target-context">
                        {pin.targetComponent && (
                          <span className="zv-popover-target-component">
                            <code>{pin.targetComponent}</code>
                          </span>
                        )}
                        {pin.targetFile && (
                          <span className="zv-popover-target-file" title={pin.targetFile}>
                            {pin.targetFile.split('/').pop() || pin.targetFile}
                          </span>
                        )}
                      </div>
                    )}

                    <p className="zv-popover-body">{pin.body}</p>

                    {pin.diffSummary && pin.status === 'applied' && (
                      <div className="zv-popover-diff-summary" title={pin.diffSummary}>
                        <span className="zv-popover-diff-label">Mutation:</span> {pin.diffSummary}
                      </div>
                    )}

                    <footer className="zv-popover-footer">
                      <span className="zv-popover-time">
                        {pin.createdAt ? new Date(pin.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Now'}
                      </span>
                      <div className="zv-popover-actions">
                        {pin.status === 'applied' ? (
                          <button
                            type="button"
                            className="zv-popover-revert-btn"
                            disabled={isPinApplying}
                            onClick={() => void handleRevertPin(pin.id)}
                            aria-label="Undo mutation"
                            title="Revert mutation to previous state"
                          >
                            <Undo2 size={12} strokeWidth={1.5} />
                            <span>Undo</span>
                          </button>
                        ) : null}

                        {pin.status !== 'applied' ? (
                          <button
                            type="button"
                            className="zv-popover-apply-btn"
                            disabled={isPinApplying}
                            onClick={() => void handleApplyPin(pin.id)}
                            aria-label="Apply with Agent"
                            title="Synthesize and apply code mutation with Agent (Cmd+Enter / Ctrl+Enter)"
                          >
                            {isPinApplying ? (
                              <Loader2 size={12} className="zv-spin" strokeWidth={1.5} />
                            ) : (
                              <Sparkles size={12} strokeWidth={1.5} />
                            )}
                            <span>Apply with Agent</span>
                            <kbd className="zv-popover-kbd">⌘↵</kbd>
                          </button>
                        ) : null}

                        <button
                          type="button"
                          className="zv-popover-resolve-btn"
                          disabled={isPinApplying}
                          onClick={() => void handleDeletePin(pin.id)}
                          aria-label="Resolve comment"
                        >
                          Resolve
                        </button>
                      </div>
                    </footer>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </AnimatePresence>

      <AnimatePresence>
        {pendingPin && (
          <motion.div
            key="pending-pin"
            className="zv-design-pin-marker zv-design-pin-marker--pending zv-design-pin-marker--selected"
            style={{ left: `${pendingPin.xPercent}%`, top: `${pendingPin.yPercent}%` }}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 450, damping: 26 }}
            whileHover={{ scale: 1.15 }}
            whileTap={{ scale: 0.92 }}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="zv-design-pin-badge">{pendingPin.number}</span>
            <motion.div
              className={`zv-linear-comment-popover zv-linear-comment-popover--new ${pendingPin.xPercent > 65 ? 'zv-linear-comment-popover--flip-left' : ''}`}
              initial={{ opacity: 0, scale: 0.94, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: -4 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              role="dialog"
              aria-label="New visual annotation"
            >
              <header className="zv-popover-header">
                <span className="zv-popover-pin-num">Pin #{pendingPin.number}</span>
                <span className="zv-popover-coords">{pendingPin.xPercent}% · {pendingPin.yPercent}%</span>
              </header>
              <textarea
                className="zv-popover-textarea"
                autoFocus
                value={pendingCommentText}
                onChange={(e) => setPendingCommentText(e.target.value)}
                placeholder="Leave design feedback on this element..."
                rows={2}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void handleCreatePin();
                  } else if (e.key === 'Escape') {
                    setPendingPin(null);
                  }
                }}
              />
              <footer className="zv-popover-footer">
                <button
                  type="button"
                  className="zv-popover-cancel-btn"
                  onClick={() => setPendingPin(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="zv-popover-submit-btn"
                  disabled={!pendingCommentText.trim()}
                  onClick={() => void handleCreatePin()}
                >
                  Post Note
                </button>
              </footer>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {effectiveInspectedElement && (
        <div
          className="zv-technical-bounding-box"
          data-testid="zv-technical-bounding-box"
          data-node-id={effectiveInspectedElement.stableId || effectiveInspectedElement.selector || 'selected-node'}
          data-micro-input-open={isMicroInputOpen ? 'true' : 'false'}
          style={{
            position: 'absolute',
            left: `${effectiveInspectedElement.dimensions?.x ?? 24}px`,
            top: `${effectiveInspectedElement.dimensions?.y ?? 48}px`,
            width: `${effectiveInspectedElement.dimensions?.width ?? 280}px`,
            height: `${effectiveInspectedElement.dimensions?.height ?? 44}px`,
            pointerEvents: 'none',
            zIndex: isMicroInputOpen ? 60 : 45,
          }}
        >
          {/* Technical subtle border-white/20 with generous breathing room */}
          <div
            className="zv-bounding-box-frame absolute -inset-1 border border-white/20 rounded-md pointer-events-none"
            data-testid="zv-bounding-box-frame"
          />

          {/* Node badge & generous Edit button header */}
          <div className="zv-bounding-box-header-row absolute -top-9 left-0 flex flex-nowrap items-center gap-2.5 whitespace-nowrap pointer-events-auto select-none">
            {/* Technical dimensions badge */}
            <div
              className="zv-bounding-box-header glass-pill flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-sans text-zinc-200 shadow-2xl"
              data-testid="zv-bounding-box-badge"
            >
              <span className="flex items-center gap-1.5 text-white font-medium tracking-normal">
                <span>{getFriendlyElementLabel(effectiveInspectedElement.tag, effectiveInspectedElement.stableId ?? undefined, t)}</span>
              </span>
              <span className="text-white/20 select-none">|</span>
              <span className="text-zinc-400 text-[10px] tabular-nums font-mono">
                {effectiveInspectedElement.dimensions?.width ?? 280} × {effectiveInspectedElement.dimensions?.height ?? 44}
              </span>
            </div>

            {/* Generous, wide, modern Edit trigger button */}
            <button
              type="button"
              className="zv-selection-trigger-pin glass-pill px-4 py-1.5 text-white hover:text-white transition-all cursor-pointer rounded-full bg-white/[0.12] hover:bg-white/[0.22] hover:border-white/35 border border-white/20 inline-flex items-center gap-2 text-xs font-medium active:scale-95 shadow-xl hover:scale-[1.02]"
              data-testid="zv-selection-trigger-pin"
              title={t('studio.microInput.editElement', 'Edit element')}
              aria-label={t('studio.microInput.editElement', 'Edit element')}
              onClick={(e) => {
                e.stopPropagation();
                setIsMicroInputOpen(true);
              }}
            >
              <span className="text-[13px] leading-none select-none font-bold text-white">⟡</span>
              <span className="tracking-wide">{t('studio.microInput.editElement', 'Edit element')}</span>
            </button>
          </div>

          {/* Malleable 3D High-Density Glass Element Editor (Zero Layout Thrashing, Proximity Light) */}
          {isMicroInputOpen && selectedTarget && (
            <ZavorthMalleableElementEditor
              target={selectedTarget}
              transform={transformMatrix}
              onCommit={(nodeId, updatedText) => {
                void handleCommitMicroInput(updatedText);
              }}
              onClose={() => {
                setIsMicroInputOpen(false);
                setMicroInputText('');
              }}
              onLiveChange={(nodeId, updatedText) => {
                try {
                  const iframes = document.querySelectorAll('iframe.zv-canvas-variant-iframe');
                  iframes.forEach((iframe) => {
                    try {
                      const doc = (iframe as HTMLIFrameElement).contentDocument;
                      if (doc) {
                        const el =
                          doc.getElementById(nodeId) ||
                          doc.querySelector(`[data-node-id="${nodeId}"]`) ||
                          (effectiveInspectedElement?.selector
                            ? doc.querySelector(effectiveInspectedElement.selector)
                            : null);
                        if (el) {
                          el.textContent = updatedText;
                        }
                      }
                    } catch (error) { clientLogger.debug('Skip if cross-origin boundary', error); }
                  });
                } catch (error) { clientLogger.debug('Silent preview degradation', error); }
              }}
              isStreaming={ghostCursor?.isStreaming}
              streamingToken={ghostCursor?.streamingToken}
              t={t}
            />
          )}
        </div>
      )}
    </div>
  );
}
