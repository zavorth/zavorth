// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../src/i18n/react';
import { SlideDeckViewer } from '../src/features/slides';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Etapa 3 — SlideDeckViewer & Inline Editing', () => {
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

  it('navigates slides via thumbnail rail and supports inline element editing', async () => {
    const onUpdate = vi.fn();
    await act(async () => {
      root.render(
        <I18nProvider locale="pt">
          <SlideDeckViewer
            title="Apresentação Zavorth"
            slides={[
              {
                id: 'slide-1',
                title: 'Capa',
                elements: [{ id: 'h1', kind: 'heading', text: 'Zavorth Desktop' }],
              },
              {
                id: 'slide-2',
                title: 'Resultados',
                elements: [{ id: 'h2', kind: 'heading', text: 'Crescimento Q4' }],
              },
            ]}
            onUpdateSlideElement={onUpdate}
          />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="slide-stage-slide-1"]')?.textContent).toContain('Zavorth Desktop');

    await act(async () => {
      (container.querySelector('[data-testid="slide-thumb-1"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="slide-stage-slide-2"]')?.textContent).toContain('Crescimento Q4');

    await act(async () => {
      (container.querySelector('[data-testid="slide-el-h2"]') as HTMLElement).click();
    });
    const input = container.querySelector('[data-testid="slide-edit-input-h2"]') as HTMLTextAreaElement;
    expect(input).not.toBeNull();
  });
});
