import React, { useState, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  IconPin,
  IconX,
  IconPlus,
} from '@tabler/icons-react';
import { MinimalTargetedEditPopover } from '../studio/MinimalTargetedEditPopover';
import {
  $annotationMode,
  $annotateStack,
  addAnnotatePin,
  updateAnnotatePinNote,
  removeAnnotatePin,
  clearAnnotatePins,
  attachPinToComposer,
  type AnnotateIdentity,
  type AnnotatePin,
  type AnnotateRect,
} from '@/core/workspace/previewOverlayStore';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export interface PreviewAnnotationOverlayProps {
  readonly isActive?: boolean;
  readonly onToggle?: () => void;
  readonly pageTitle?: string;
  readonly pageUrl?: string;
  readonly resolveElementAtPoint?: (clientX: number, clientY: number) => Promise<AnnotateIdentity | null>;
  readonly captureElementCrop?: (bounds?: AnnotateRect) => Promise<string | undefined>;
}

export const PreviewAnnotationOverlay: React.FC<PreviewAnnotationOverlayProps> = ({
  isActive: propIsActive,
  onToggle,
  pageTitle = 'Preview',
  pageUrl = 'http://localhost:3000',
  resolveElementAtPoint,
  captureElementCrop,
}) => {
  const t = useTranslator();
  const storeMode = useStore($annotationMode);
  const stack = useStore($annotateStack);

  const isActive = propIsActive !== undefined ? propIsActive : storeMode;
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  const handleCanvasClick = useCallback(
    async (e: React.MouseEvent<HTMLDivElement>) => {
      // Avoid triggering when clicking within note card or buttons
      if ((e.target as HTMLElement).closest('.annotation-ui-interactive')) {
        return;
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const x = Math.max(0, Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
      const y = Math.max(0, Math.min(100, Math.round(((e.clientY - rect.top) / rect.height) * 100)));

      let identity: AnnotateIdentity | undefined;
      if (resolveElementAtPoint) {
        try {
          const resolved = await resolveElementAtPoint(e.clientX, e.clientY);
          if (resolved) {
            identity = resolved;
          }
        } catch (err) {
          rendererLogger.warn('[PreviewAnnotationOverlay] Failed to resolve DOM element at point:', err);
        }
      }

      let imageDataUrl: string | undefined;
      if (identity?.elementBounds && captureElementCrop) {
        try {
          imageDataUrl = await captureElementCrop(identity.elementBounds);
        } catch (err) {
          rendererLogger.warn('[PreviewAnnotationOverlay] Failed to capture element crop:', err);
        }
      }

      const newPin = addAnnotatePin({
        kind: identity ? 'element' : 'area',
        note: '',
        rect: { x, y, width: identity?.elementBounds?.width ?? 0, height: identity?.elementBounds?.height ?? 0 },
        pageTitle,
        pageUrl,
        ...(imageDataUrl ? { imageDataUrl } : {}),
        ...(identity ? { identity } : {}),
      });

      setSelectedPinId(newPin.id);
    },
    [pageTitle, pageUrl, resolveElementAtPoint, captureElementCrop],
  );

  const handleAttach = useCallback((pin: AnnotatePin) => {
    attachPinToComposer(pin);
  }, []);

  if (!isActive) {
    return null;
  }

  const selectedPin = stack.pins.find((p) => p.id === selectedPinId) || stack.pins[stack.pins.length - 1];

  return (
    <div
      data-testid="preview-annotation-overlay"
      onClick={handleCanvasClick}
      className="absolute inset-0 z-30 flex flex-col justify-between p-3 bg-black/20 backdrop-blur-[1px] cursor-crosshair select-none"
    >
      {/* Top Banner: Hint & Controls */}
      <div className="annotation-ui-interactive flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-zv-surface/95 border border-zv-line shadow-zv-md backdrop-blur-md cursor-default">
        <div className="flex items-center gap-2 text-xs text-zv-primary">
          <IconPin size={14} className="text-zv-accent-solid animate-bounce" />
          <span className="font-medium">{t('annotate.hint')}</span>
        </div>

        <div className="flex items-center gap-2">
          {stack.pins.length > 0 && (
            <button
              type="button"
              onClick={() => clearAnnotatePins()}
              className="px-2 py-1 rounded text-[11px] font-medium text-zv-muted hover:text-zv-danger hover:bg-zv-hover transition-colors cursor-pointer"
            >
              {t('annotate.clearAll')}
            </button>
          )}

          {onToggle && (
            <button
              type="button"
              onClick={onToggle}
              className="p-1 rounded text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              aria-label={t('action.cancel')}
            >
              <IconX size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Minimalist floating pill (input + real Gateway STT mic + send) for Selected Pin */}
      {selectedPin && (
        <div className="annotation-ui-interactive relative w-full h-14 cursor-default">
          <MinimalTargetedEditPopover
            testId="browser-inspect-comment-popover"
            value={selectedPin.note}
            placeholder={t('annotate.placeholder', { index: selectedPin.number })}
            onChange={(next) => updateAnnotatePinNote(selectedPin.id, next)}
            onSubmit={() => handleAttach(selectedPin)}
            onDismiss={() => removeAnnotatePin(selectedPin.id)}
          />
        </div>
      )}

      {/* Bottom Tray: Active Pin Badges */}
      {stack.pins.length > 0 && (
        <div className="annotation-ui-interactive flex items-center justify-center gap-1.5 overflow-x-auto p-1.5 rounded-full bg-zv-surface/90 border border-zv-line shadow-zv-md backdrop-blur-md self-center cursor-default max-w-full">
          {stack.pins.map((pin) => {
            const isSelected = pin.id === (selectedPin?.id ?? '');
            return (
              <button
                key={pin.id}
                type="button"
                onClick={() => setSelectedPinId(pin.id)}
                className={`flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-zv-accent-solid text-zv-accent-contrast font-bold shadow-xs'
                    : 'bg-zv-sunken text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
                }`}
              >
                <span>#{pin.number}</span>
                {pin.note && (
                  <span className="size-1 rounded-full bg-zv-success-solid" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
