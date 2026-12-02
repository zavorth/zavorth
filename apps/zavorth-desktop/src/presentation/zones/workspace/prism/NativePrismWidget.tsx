import React, { useCallback } from 'react';
import type { MediaLightboxItem } from '@zavorth/ui/features/chat';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';
import { PrismBlockRenderer } from './PrismBlockRenderer';
import {
  ChartViewRenderer,
  ChoiceRenderer,
  DataTableRenderer,
  InteractiveFormRenderer,
  MapViewRenderer,
  MetricCardRenderer,
  QuizRenderer,
  TimelineRenderer,
  UnsupportedWidgetState,
} from './native';

const NATIVE_PRISM_TEMPLATES = new Set<string>([
  'interactive-choice',
  'single-choice',
  'multi-choice',
  'quiz',
  'ui-tree',
  'metric-card',
  'data-table',
  'timeline-view',
  'interactive-form',
  'chart-view',
  'streaming-chart',
  'map-view',
  'simulator',
  'slider',
]);

/** Reports whether the desktop renders this template natively, without an iframe. */
export function isNativePrismTemplate(template?: string): boolean {
  return typeof template === 'string' && NATIVE_PRISM_TEMPLATES.has(template);
}

export interface NativePrismWidgetProps {
  readonly widget: DesktopWidgetSpec;
  readonly onIntent?: (prompt: string) => void;
  readonly onOpenLightbox?: ((item: MediaLightboxItem) => void) | undefined;
}

export const NativePrismWidget: React.FC<NativePrismWidgetProps> = ({
  widget,
  onIntent,
  onOpenLightbox,
}) => {
  const sendIntent = useCallback(
    (prompt: string) => {
      if (onIntent) {
        onIntent(prompt);
        return;
      }
      window.dispatchEvent(new CustomEvent('zavorth:composer:prompt', { detail: prompt }));
    },
    [onIntent],
  );

  switch (widget.template) {
    case 'interactive-choice':
    case 'single-choice':
    case 'multi-choice':
      return <ChoiceRenderer widget={widget} onSendIntent={sendIntent} />;
    case 'quiz':
      return <QuizRenderer widget={widget} onSendIntent={sendIntent} />;
    case 'ui-tree':
    case 'simulator':
    case 'slider':
      return (
        <PrismBlockRenderer
          widget={widget}
          onSendIntent={sendIntent}
          onOpenLightbox={onOpenLightbox}
        />
      );
    case 'metric-card':
      return <MetricCardRenderer widget={widget} onSendIntent={sendIntent} />;
    case 'data-table':
      return <DataTableRenderer widget={widget} onSendIntent={sendIntent} />;
    case 'timeline-view':
      return <TimelineRenderer widget={widget} onSendIntent={sendIntent} />;
    case 'interactive-form':
      return <InteractiveFormRenderer widget={widget} onSendIntent={sendIntent} />;
    case 'chart-view':
    case 'streaming-chart':
      return <ChartViewRenderer widget={widget} onSendIntent={sendIntent} />;
    case 'map-view':
      return <MapViewRenderer widget={widget} onSendIntent={sendIntent} />;
    default:
      return <UnsupportedWidgetState widget={widget} />;
  }
};
