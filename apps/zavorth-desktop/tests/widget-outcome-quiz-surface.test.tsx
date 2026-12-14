import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';
import {
  $desktopWidgets,
  getDesktopWidgetOutcome,
  upsertDesktopWidget,
} from '@/core/prism/widgetsStore';
import { QuizRenderer } from '@/presentation/zones/workspace/prism/native/QuizRenderer';
import { PrismWidgetSurface } from '@/presentation/zones/workspace/prism/PrismWidgetSurface';
import { PrismWidgetCard } from '@/presentation/zones/workspace/prism/PrismWidgetCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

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

function buildWidget(overrides: Partial<DesktopWidgetSpec> = {}): DesktopWidgetSpec {
  return {
    id: 'widget-outcome-test',
    title: 'Model output',
    createdAt: 0,
    updatedAt: 0,
    state: {},
    ...overrides,
  };
}

beforeEach(() => {
  $desktopWidgets.set({});
});

afterEach(() => {
  for (const root of roots.splice(0)) {
    act(() => root.unmount());
  }
  document.body.innerHTML = '';
});

/**
 * Phase 5 item 3 on real components: submitting a quiz persists its
 * structured outcome in the widget store and shows the recorded-result
 * badge on the card; an unrenderable streaming spec offers a recoverable
 * retry instead of a dead end.
 */
describe('widget outcome return channel', () => {
  it('persists a graded quiz outcome on submit and still sends the intent', () => {
    const widget = buildWidget({
      template: 'quiz',
      report: {
        questions: [
          {
            id: 'q1',
            question: 'Which approach?',
            correctId: 'a',
            options: [
              { id: 'a', title: 'Alpha' },
              { id: 'b', title: 'Beta' },
            ],
          },
        ],
      },
    });
    upsertDesktopWidget(widget);
    const onSendIntent = vi.fn();
    const container = render(<QuizRenderer widget={widget} onSendIntent={onSendIntent} />);

    const option = Array.from(container.querySelectorAll('button'))
      .find((button) => (button.textContent || '').includes('Alpha'));
    expect(option).toBeTruthy();
    act(() => {
      (option as HTMLButtonElement).click();
    });
    const finish = container.querySelector('[data-testid="prism-quiz-finish"]') as HTMLButtonElement;
    expect(finish).toBeTruthy();
    act(() => {
      finish.click();
    });

    expect(onSendIntent).toHaveBeenCalledWith('Model output — Score: 1/1');
    const outcome = getDesktopWidgetOutcome(widget.id);
    expect(outcome?.kind).toBe('quiz');
    expect(outcome?.summary).toBe('Model output — Score: 1/1');
    expect(outcome?.data).toEqual({
      answers: { q1: 'a' },
      correct: 1,
      total: 1,
      graded: true,
    });
  });

  it('shows the recorded badge on the widget card after submission', () => {
    const widget = buildWidget({
      template: 'quiz',
      report: {
        questions: [
          {
            id: 'q1',
            question: 'Which approach?',
            options: [
              { id: 'a', title: 'Alpha' },
              { id: 'b', title: 'Beta' },
            ],
          },
        ],
      },
    });
    upsertDesktopWidget({ ...widget, state: { __streaming: false } });
    const container = render(<PrismWidgetCard spec={widget} variant="inline" onIntent={vi.fn()} />);

    const option = Array.from(container.querySelectorAll('button'))
      .find((button) => (button.textContent || '').includes('Beta'));
    expect(option).toBeTruthy();
    act(() => {
      (option as HTMLButtonElement).click();
    });
    const finish = container.querySelector('[data-testid="prism-quiz-finish"]') as HTMLButtonElement;
    act(() => {
      finish.click();
    });

    const badge = container.querySelector('[data-testid="prism-widget-outcome"]');
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toContain('Which approach?: Beta');
    expect(getDesktopWidgetOutcome(widget.id)?.data).toEqual({ answers: { q1: 'b' }, graded: false });
  });

  it('offers a recoverable retry for an unrenderable streaming spec', () => {
    const onRetryWidget = vi.fn();
    const container = render(
      <PrismWidgetSurface
        widget={buildWidget({ template: 'quantum-canvas', state: { __streaming: true } })}
        onRetryWidget={onRetryWidget}
      />,
    );

    expect(container.querySelector('[data-testid="prism-widget-unsupported"]')).toBeTruthy();
    const retry = container.querySelector('[data-testid="prism-widget-retry"]') as HTMLButtonElement;
    expect(retry).toBeTruthy();
    act(() => {
      retry.click();
    });
    expect(onRetryWidget).toHaveBeenCalledTimes(1);
  });

  it('does not offer retry for a settled unsupported spec without a retry handler', () => {
    const container = render(
      <PrismWidgetSurface widget={buildWidget({ template: 'quantum-canvas' })} />,
    );
    expect(container.querySelector('[data-testid="prism-widget-retry"]')).toBeNull();
  });
});
