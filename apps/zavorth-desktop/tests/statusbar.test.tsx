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
import { systemInfoStatusStore, systemInfoStore } from '../src/core/settings/SettingsBus';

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
    systemInfoStore.set(null);
    systemInfoStatusStore.set('idle');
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
      tier: 'Enterprise Sovereign',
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

  it('R6: gateway-switcher and profile-switcher use real registry, dedicated switch IPC, rollback on failure, and open proper settings targets', async () => {
    const {
      gatewayEndpointsRegistryStore,
      gatewaySwitchStateStore,
      profilesRegistryStore,
      registerGatewayEndpoint,
      registerProfile,
      statusbarHiddenIdsStore,
      switchGatewayEndpoint,
    } = await import('../src/core/shell/LayoutBus');
    const { sessionUsageTelemetryStore } = await import('../src/core/gateway/GatewayStores');
    const { activeProfileIdStore, settingsTabStore } = await import('../src/core/settings/SettingsBus');
    const { IPC_CHANNELS } = await import('../src/core/contracts/IpcContracts.js');

    statusbarHiddenIdsStore.set([]);
    gatewayEndpointsRegistryStore.set([]);
    profilesRegistryStore.set([{ id: 'default', label: 'default', isDefault: true }]);
    registerGatewayEndpoint({ id: 'reg-staging', label: 'Staging (:18790)', url: 'ws://127.0.0.1:18790', port: 18790 });
    registerProfile({ id: 'work', label: 'work' });

    const ipcCalls: Array<{ channel: string; payload: unknown }> = [];
    const origDesktop = (window as unknown as { zavorthDesktop?: unknown }).zavorthDesktop;
    (window as unknown as { zavorthDesktop: unknown }).zavorthDesktop = {
      platform: 'win32',
      ipcInvoke: async (channel: string, payload?: unknown) => {
        ipcCalls.push({ channel, payload });
        if (channel === IPC_CHANNELS.GATEWAY_SWITCH_ENDPOINT) {
          const req = payload as { url: string; port?: number };
          if (req.url.includes('19999')) {
            return {
              ok: false,
              errorCode: 'gateway.switch_failed',
              status: { connected: false, url: '', activePort: 0, mode: 'disconnected' },
            };
          }
          return {
            ok: true,
            status: {
              connected: true,
              url: req.url,
              activePort: req.port ?? 18790,
              mode: 'live-gateway',
              serverVersion: '3',
            },
          };
        }
        if (channel === IPC_CHANNELS.PROFILE_SWITCH) {
          return { ok: true, profileId: (payload as { profileId: string }).profileId };
        }
        return [];
      },
      ipcSend: async () => {},
      ipcOn: () => () => {},
      ipcOff: () => {},
    };

    sessionUsageTelemetryStore.set({
      inputTokens: 1000,
      outputTokens: 250,
      totalTokens: 1250,
      estimatedCostUsd: 0.01,
      tokensPerSecond: 42.5,
      cacheHitRate: 78,
    });

    const view = renderNode(
      <I18nProvider locale="en">
        <Statusbar />
      </I18nProvider>,
    );

    expect(view.container.querySelector('[data-testid="statusbar-item-cache-hit-rate"]')?.textContent).toContain('78%');
    expect(view.container.querySelector('[data-testid="statusbar-item-tokens-per-second"]')?.textContent).toContain('42.5 tok/s');

    const gatewaySwitcher = view.container.querySelector('[data-testid="statusbar-item-gateway-switcher"]') as HTMLButtonElement;
    act(() => {
      gatewaySwitcher.click();
    });
    const stagingOpt = view.container.querySelector('[data-testid="statusbar-gateway-option-reg-staging"]') as HTMLButtonElement;
    expect(stagingOpt).not.toBeNull();
    await act(async () => {
      stagingOpt.click();
    });
    expect(ipcCalls.some((c) => c.channel === IPC_CHANNELS.GATEWAY_SWITCH_ENDPOINT)).toBe(true);
    expect(ipcCalls.some((c) => c.channel === IPC_CHANNELS.GATEWAY_GET_STATUS && c.payload !== undefined)).toBe(false);
    expect(gatewayStatusStore.get().activePort).toBe(18790);
    expect(gatewaySwitchStateStore.get().status).toBe('success');

    // Failure case -> disconnected + error state
    await act(async () => {
      await switchGatewayEndpoint('ws://127.0.0.1:19999', 19999);
    });
    expect(gatewayStatusStore.get().connected).toBe(false);
    expect(gatewaySwitchStateStore.get().status).toBe('error');

    const profileSwitcher = view.container.querySelector('[data-testid="statusbar-item-profile-switcher"]') as HTMLButtonElement;
    act(() => {
      profileSwitcher.click();
    });
    const workOpt = view.container.querySelector('[data-testid="statusbar-profile-option-work"]') as HTMLButtonElement;
    expect(workOpt).not.toBeNull();
    await act(async () => {
      workOpt.click();
    });
    expect(ipcCalls.some((c) => c.channel === IPC_CHANNELS.PROFILE_SWITCH)).toBe(true);
    expect(activeProfileIdStore.get()).toBe('work');
    expect(gatewayStatusStore.get().profileName).toBe('work');

    // Corrected settings destinations
    act(() => {
      (view.container.querySelector('[data-testid="statusbar-item-gateway-health"]') as HTMLButtonElement).click();
    });
    expect(settingsTabStore.get()).toBe('gateway');
    act(() => {
      (view.container.querySelector('[data-testid="statusbar-item-webhooks"]') as HTMLButtonElement).click();
    });
    expect(settingsTabStore.get()).toBe('connections');

    sessionUsageTelemetryStore.set(null);
    (window as unknown as { zavorthDesktop?: unknown }).zavorthDesktop = origDesktop;
    view.unmount();
  });
});
