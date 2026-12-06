import React, { useState, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  IconPin,
  IconSend,
  IconTrash,
  IconX,
  IconPlus,
} from '@tabler/icons-react';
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
} from '@/core/workspace/previewOverlayStore';

export interface PreviewAnnotationOverlayProps {
  readonly isActive?: boolean;
  readonly onToggle?: () => void;
  readonly pageTitle?: string;
  readonly pageUrl?: string;
  readonly resolveElementAtPoint?: (clientX: number, clientY: number) => Promise<AnnotateIdentity | null>;
}

export const PreviewAnnotationOverlay: React.FC<PreviewAnnotationOverlayProps> = ({
  isActive: propIsActive,
  onToggle,
  pageTitle = 'Preview',
  pageUrl = 'http://localhost:3000',
  resolveElementAtPoint,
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
          console.warn('[PreviewAnnotationOverlay] Failed to resolve DOM element at point:', err);
        }
      }

      const newPin = addAnnotatePin({
        kind: identity ? 'element' : 'area',
        note: '',
        rect: { x, y, width: 0, height: 0 },
        pageTitle,
        pageUrl,
        ...(identity ? { identity } : {}),
      });

      setSelectedPinId(newPin.id);
    },
    [pageTitle, pageUrl, resolveElementAtPoint],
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

      {/* Floating Interactive Card for Selected Pin */}
      {selectedPin && (
        <div className="annotation-ui-interactive self-center w-full max-w-sm p-3 rounded-xl bg-zv-surface border border-zv-line shadow-zv-xl cursor-default flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex items-center justify-center size-5 rounded-full bg-zv-accent-solid text-zv-accent-contrast text-[11px] font-bold">
                {selectedPin.number}
              </span>
              <span className="text-xs font-semibold text-zv-primary">
                {t('annotate.pinLabel', { index: selectedPin.number })}
              </span>
              {selectedPin.identity?.selector && (
                <span className="max-w-[160px] truncate rounded bg-zv-sunken px-1.5 py-0.5 font-mono text-[10px] text-zv-muted">
                  {selectedPin.identity.selector}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => removeAnnotatePin(selectedPin.id)}
              className="p-1 rounded text-zv-muted hover:text-zv-danger hover:bg-zv-hover transition-colors cursor-pointer"
              title="Delete pin"
            >
              <IconTrash size={12} />
            </button>
          </div>

          <textarea
            value={selectedPin.note}
            onChange={(e) => updateAnnotatePinNote(selectedPin.id, e.target.value)}
            placeholder={t('annotate.placeholder', { index: selectedPin.number })}
            rows={2}
            className="w-full px-2.5 py-1.5 rounded-lg bg-zv-sunken border border-zv-line text-xs text-zv-primary placeholder:text-zv-muted resize-none focus:outline-none focus:border-zv-primary"
          />

          <div className="flex items-center justify-end gap-2 pt-1 border-t border-zv-line">
            <button
              type="button"
              onClick={() => handleAttach(selectedPin)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-zv-accent-solid text-zv-accent-contrast text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer shadow-xs"
            >
              <IconSend size={12} />
              <span>{t('annotate.attachToComposer')}</span>
            </button>
          </div>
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
