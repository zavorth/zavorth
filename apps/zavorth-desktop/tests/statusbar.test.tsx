// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import {
  Statusbar,
  STATUSBAR_LEFT_ITEM_IDS,
  STATUSBAR_RIGHT_ITEM_IDS,
} from '../src/presentation/zones/chrome/Statusbar';
import {
  STATUSBAR_HIDDEN_BY_DEFAULT,
  statusbarHiddenIdsStore,
  statusbarVisibleStore,
} from '../src/core/shell/LayoutBus';

function renderNode(ui: React.ReactElement): { container: HTMLElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(ui);
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('Statusbar F1-B Render, Order & i18n Integrity', () => {
  beforeEach(() => {
    localStorage.clear();
    statusbarVisibleStore.set(true);
    statusbarHiddenIdsStore.set([]);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('preserves exact 9 left + 10 right item IDs and 10 default hidden IDs', () => {
    expect(STATUSBAR_LEFT_ITEM_IDS).toEqual([
      'command-center',
      'gateway-switcher',
      'profile-switcher',
      'gateway-health',
      'free-tier',
      'workspace-cwd',
      'agents',
      'cron',
      'webhooks',
    ]);
    expect(STATUSBAR_RIGHT_ITEM_IDS).toEqual([
      'running-timer',
      'context-usage',
      'cache-hit-rate',
      'tokens-per-second',
      'session-timer',
      'system-resources',
      'approval-mode',
      'terminal',
      'version-client',
      'version-backend',
    ]);
    expect(STATUSBAR_HIDDEN_BY_DEFAULT).toHaveLength(10);
  });

  it('renders only catalogue-backed labels or dynamic store values in the DOM', () => {
    const view = renderNode(
      <I18nProvider locale="en">
        <Statusbar />
      </I18nProvider>,
    );

    const footer = view.container.querySelector('[data-testid="desktop-statusbar"]');
    expect(footer).not.toBeNull();
    const catalogueValues = new Set<string>(Object.values(EN_MESSAGES));

    const gatewaySwitcher = view.container.querySelector('[data-testid="statusbar-item-gateway-switcher"]');
    expect(catalogueValues.has(gatewaySwitcher?.textContent?.trim() ?? '')).toBe(true);

    const webhooks = view.container.querySelector('[data-testid="statusbar-item-webhooks"]');
    expect(catalogueValues.has(webhooks?.textContent?.trim() ?? '')).toBe(true);

    expect(footer?.textContent).not.toContain('gw:ready');
    expect(footer?.textContent).not.toContain('v2.0.0');
    view.unmount();
  });
});
