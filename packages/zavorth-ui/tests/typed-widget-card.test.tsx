// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  TypedWidgetCard,
  WIDGET_SPEC_KINDS,
  validateWidgetSpec,
} from '../src/features/dashboard';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Etapa 2 — TypedWidgetCard (12 structured kinds) & WidgetSpec validation', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('supports all 12 canonical kinds and enforces density caps', () => {
    expect(WIDGET_SPEC_KINDS).toHaveLength(12);

    const valid = validateWidgetSpec({
      id: 'w-kpi',
      kind: 'kpi',
      title: 'PRs abertos',
      value: '14',
      delta: '+3',
      note: 'Atualizado via leitura automática',
    });
    expect(valid.ok).toBe(true);

    const tooLongTitle = validateWidgetSpec({
      id: 'w-bad',
      kind: 'kpi',
      title: 'T'.repeat(80),
    });
    expect(tooLongTitle.ok).toBe(false);
  });

  it('renders KPI, Goal, and Bars TypedWidgetCard cleanly', async () => {
    await act(async () => {
      root.render(
        <div>
          <TypedWidgetCard
            spec={{ id: 'kpi-1', kind: 'kpi', title: 'Receita Mensal', value: 'R$ 48k', delta: '+14%' }}
          />
          <TypedWidgetCard
            spec={{ id: 'goal-1', kind: 'goal', title: 'Meta Sprint', current: 18, target: 24 }}
          />
          <TypedWidgetCard
            spec={{
              id: 'bars-1',
              kind: 'bars',
              title: 'Tokens por Modelo',
              data: [
                { label: 'Sonnet', value: 64, formatted: '64%' },
                { label: 'Gemini', value: 36, formatted: '36%' },
              ],
            }}
          />
        </div>,
      );
    });

    expect(container.querySelector('[data-testid="typed-widget-kpi-1"]')?.textContent).toContain('R$ 48k');
    expect(container.querySelector('[data-testid="typed-widget-goal-1"]')?.textContent).toContain('75%');
    expect(container.querySelector('[data-testid="typed-widget-bars-1"]')?.textContent).toContain('Sonnet');
  });
});
