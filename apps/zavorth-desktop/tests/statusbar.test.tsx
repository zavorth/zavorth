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
  gatewayStatusStore,
  statusbarHiddenIdsStore,
  statusbarVisibleStore,
} from '../src/core/shell/LayoutBus';
import { permissionModeStore } from '../src/core/session/SessionBus';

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

  it('R6: translates approval mode across locales and cycles properly', () => {
    permissionModeStore.set('Workspace Auto');
    const viewEn = renderNode(
      <I18nProvider locale="en">
        <Statusbar />
      </I18nProvider>,
    );
    const itemEn = viewEn.container.querySelector('[data-testid="statusbar-item-approval-mode"]');
    expect(itemEn?.textContent?.trim()).toBe('Workspace Auto');
    viewEn.unmount();

    permissionModeStore.set('Ask Before Running');
    const viewPt = renderNode(
      <I18nProvider locale="pt">
        <Statusbar />
      </I18nProvider>,
    );
    const itemPt = viewPt.container.querySelector('[data-testid="statusbar-item-approval-mode"]');
    expect(itemPt?.textContent?.trim()).toBe('Perguntar Antes de Executar');
    viewPt.unmount();

    permissionModeStore.set('Plan Only');
    const viewEs = renderNode(
      <I18nProvider locale="es">
        <Statusbar />
      </I18nProvider>,
    );
    const itemEs = viewEs.container.querySelector('[data-testid="statusbar-item-approval-mode"]');
    expect(itemEs?.textContent?.trim()).toBe('Solo Planificar');
    viewEs.unmount();
  });

  it('R6: free-tier uses real gateway tier, omits item if no tier field, and never shows mode', () => {
    // Mode is live-gateway, but no tier field -> must be omitted
    gatewayStatusStore.set({
      connected: true,
      url: 'http://localhost:18888',
      activePort: 18888,
      mode: 'live-gateway',
    });
    const viewNoTier = renderNode(
      <I18nProvider locale="en">
        <Statusbar />
      </I18nProvider>,
    );
    expect(viewNoTier.container.querySelector('[data-testid="statusbar-item-free-tier"]')).toBeNull();
    expect(viewNoTier.container.textContent).not.toContain('live-gateway');
    viewNoTier.unmount();

    // With explicit tier field -> rendered with real tier value
    gatewayStatusStore.set({
      connected: true,
      url: 'http://localhost:18888',
      activePort: 18888,
      mode: 'live-gateway',
      ...({ tier: 'Enterprise Sovereign' } as Record<string, string>),
    });
    const viewWithTier = renderNode(
      <I18nProvider locale="en">
        <Statusbar />
      </I18nProvider>,
    );
    const tierItem = viewWithTier.container.querySelector('[data-testid="statusbar-item-free-tier"]');
    expect(tierItem).not.toBeNull();
    expect(tierItem?.textContent?.trim()).toBe('Enterprise Sovereign');
    expect(viewWithTier.container.textContent).not.toContain('live-gateway');
    viewWithTier.unmount();
  });

  it('R6: gateway-switcher and profile-switcher labels describe what will happen', () => {
    const view = renderNode(
      <I18nProvider locale="en">
        <Statusbar />
      </I18nProvider>,
    );
    const gatewaySwitcher = view.container.querySelector('[data-testid="statusbar-item-gateway-switcher"]');
    expect(gatewaySwitcher?.getAttribute('title')).toBe('AI Providers');
    expect(gatewaySwitcher?.getAttribute('aria-label')).toBe('AI Providers');

    const profileSwitcher = view.container.querySelector('[data-testid="statusbar-item-profile-switcher"]');
    expect(profileSwitcher?.getAttribute('title')).toBe('General');
    expect(profileSwitcher?.getAttribute('aria-label')).toBe('General');
    view.unmount();
  });
});
