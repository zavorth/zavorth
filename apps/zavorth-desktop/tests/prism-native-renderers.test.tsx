import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';
import { PrismWidgetSurface } from '@/presentation/zones/workspace/prism/PrismWidgetSurface';
import { PrismBlockRenderer } from '@/presentation/zones/workspace/prism/PrismBlockRenderer';
import {
  ChartViewRenderer,
  MapViewRenderer,
  QuizRenderer,
  UnsupportedWidgetState,
} from '@/presentation/zones/workspace/prism/native';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

function buildWidget(overrides: Partial<DesktopWidgetSpec> = {}): DesktopWidgetSpec {
  return {
    id: 'widget-test',
    title: 'Model output',
    createdAt: 0,
    updatedAt: 0,
    state: {},
    ...overrides,
  };
}

function render(ui: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(<I18nProvider locale="en">{ui}</I18nProvider>);
  });
  return container;
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    act(() => root.unmount());
  }
  document.body.innerHTML = '';
});

describe('native Prism renderers', () => {
  it('shows an explicit empty chart state instead of inventing a series', () => {
    const container = render(
      <ChartViewRenderer widget={buildWidget({ template: 'chart-view' })} onSendIntent={vi.fn()} />,
    );

    expect(container.textContent).toContain('This chart has no data series.');
    expect(container.querySelector('svg[role="img"]')).toBeNull();
  });

  it('shows an explicit empty map state when no marker has valid coordinates', () => {
    const container = render(
      <MapViewRenderer
        widget={buildWidget({
          template: 'map-view',
          report: { markers: [{ label: 'Nowhere' }, { label: 'Out of range', lat: 91, lng: 0 }] },
        })}
        onSendIntent={vi.fn()}
      />,
    );

    expect(container.textContent).toContain('This map has no markers with valid coordinates.');
  });

  it('sends quiz answers without a score when the model supplied no answer key', () => {
    const onSendIntent = vi.fn();
    const container = render(
      <QuizRenderer
        widget={buildWidget({
          template: 'quiz',
          report: {
            questions: [
              {
                question: 'Which approach?',
                options: [
                  { id: 'a', title: 'Alpha' },
                  { id: 'b', title: 'Beta' },
                ],
              },
            ],
          },
        })}
        onSendIntent={onSendIntent}
      />,
    );

    expect(container.textContent).toContain('no answer key');

    const option = container.querySelector('button');
    expect(option).not.toBeNull();
    act(() => {
      (option as HTMLButtonElement).click();
    });

    const finishButton = container.querySelector('[data-testid="prism-quiz-finish"]');
    expect(finishButton).not.toBeNull();
    act(() => {
      (finishButton as HTMLButtonElement).click();
    });

    expect(onSendIntent).toHaveBeenCalledWith('Which approach?: Alpha');
    expect(container.textContent).not.toContain('Score:');
  });

  it('names the template it cannot render', () => {
    const container = render(
      <UnsupportedWidgetState widget={buildWidget({ template: 'quantum-canvas' })} />,
    );

    expect(container.textContent).toContain('This widget cannot be rendered');
    expect(container.textContent).toContain('quantum-canvas');
  });

  it('hydrates a simulator from persisted state and computes its metrics from that state', () => {
    const container = render(
      <PrismBlockRenderer
        widget={buildWidget({
          template: 'simulator',
          state: { threshold: 42 },
          report: {
            blocks: [
              {
                type: 'slider',
                stateKey: 'threshold',
                label: 'Threshold',
                min: 0,
                max: 100,
                step: 1,
              },
              { type: 'metric', label: 'Double', formula: 'threshold * 2' },
            ],
          },
        })}
        onSendIntent={vi.fn()}
      />,
    );

    expect(container.textContent).toContain('42');
    expect(container.textContent).toContain('84');
  });

  it('shows an explicit empty state for a simulator without blocks', () => {
    const container = render(
      <PrismBlockRenderer
        widget={buildWidget({ template: 'simulator', report: {} })}
        onSendIntent={vi.fn()}
      />,
    );

    expect(container.textContent).toContain('Nothing here yet');
  });
});

describe('PrismWidgetSurface routing', () => {
  it('routes a native template to its renderer', () => {
    const container = render(
      <PrismWidgetSurface
        widget={buildWidget({ template: 'chart-view', report: { data: [{ label: 'A', value: 3 }] } })}
      />,
    );

    expect(container.querySelector('[data-testid="native-prism-chart-view"]')).not.toBeNull();
  });

  it('routes an unknown template to the unsupported state', () => {
    const container = render(
      <PrismWidgetSurface widget={buildWidget({ template: 'unknown-template' })} />,
    );

    expect(container.querySelector('[data-testid="prism-widget-unsupported"]')).not.toBeNull();
  });
});
