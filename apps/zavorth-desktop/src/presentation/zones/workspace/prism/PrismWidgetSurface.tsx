import React from 'react';
import type { MediaLightboxItem } from '@zavorth/ui/features/chat';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';
import { DesktopPrismWidgetHost, type DesktopPrismWidgetHostHandle } from './DesktopPrismWidgetHost';
import { NativePrismWidget, isNativePrismTemplate } from './NativePrismWidget';
import { PrismBlockRenderer } from './PrismBlockRenderer';
import { UnsupportedWidgetState } from './native';
import { translateAnyGenerativeUiToPrismTree } from '@/core/prism/prismAdapterRegistry';

export interface PrismWidgetSurfaceProps {
  readonly widget: DesktopWidgetSpec;
  readonly fullView?: boolean;
  readonly className?: string;
  readonly onIntent?: (prompt: string) => void;
  readonly onOpenLightbox?: ((item: MediaLightboxItem) => void) | undefined;
  readonly hostRef?: React.Ref<DesktopPrismWidgetHostHandle>;
  /** Recoverable retry offered when the spec cannot be rendered (yet). */
  readonly onRetryWidget?: () => void;
}

/**
 * The single routing point between the three ways a Prism widget can exist:
 * model-authored code in a sandbox, a native template, or a specification
 * this surface cannot render.
 */
export const PrismWidgetSurface: React.FC<PrismWidgetSurfaceProps> = ({
  widget,
  fullView = false,
  className = '',
  onIntent,
  onOpenLightbox,
  hostRef,
  onRetryWidget,
}) => {
  const isIncompleteStream = widget.state?.__streaming === true || widget.state?.__partial === true;
  if (widget.widgetCode && widget.widgetCode.trim().length > 0) {
    return (
      <DesktopPrismWidgetHost
        ref={hostRef}
        spec={widget}
        widgetId={widget.id}
        fullView={fullView}
        className={className}
        onIntent={onIntent}
      />
    );
  }

  if (isNativePrismTemplate(widget.template)) {
    return (
      <NativePrismWidget
        widget={widget}
        onIntent={onIntent}
        onOpenLightbox={onOpenLightbox}
      />
    );
  }

  if (widget.report !== undefined && translateAnyGenerativeUiToPrismTree(widget.report)) {
    return (
      <PrismBlockRenderer
        widget={widget}
        onSendIntent={(prompt) => {
          if (onIntent) {
            onIntent(prompt);
            return;
          }
          window.dispatchEvent(new CustomEvent('zavorth:composer:prompt', { detail: prompt }));
        }}
        onOpenLightbox={onOpenLightbox}
      />
    );
  }

  return (
    <UnsupportedWidgetState
      widget={widget}
      onRetry={isIncompleteStream || onRetryWidget ? onRetryWidget : undefined}
    />
  );
};
