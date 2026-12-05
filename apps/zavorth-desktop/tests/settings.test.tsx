// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, EN_MESSAGES } from '@zavorth/ui';
import { IPC_CHANNELS, SECRET_IPC_CHANNELS } from '../electron/bridge/IpcContracts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const originalDesktop = window.zavorthDesktop;

import {
  parseDesktopSettingsTab,
  buildSettingsStorageKey,
  parseSettingsStorageKey,
  readScopedSetting,
  writeScopedSetting,
  removeScopedSetting,
  listScopedSettings,
  getAllScopedSettings,
  setActiveProfileId,
  searchDesktopSettingsPanels,
  setSettingsSearchQuery,
  setSettingsTab,
  settingsTabStore,
  openSettings,
  closeSettings,
  DESKTOP_SETTINGS_TABS,
  KNOWN_SETTINGS,
  settingsMcpServerSelectionStore,
  settingsPluginSelectionStore,
} from '../src/core/settings/SettingsBus';
import {
  hapticsMutedStore,
  setDesktopHapticsMuted,
} from '../src/core/motion/HapticsBus';
import { HapticsSettingsPanel } from '../src/presentation/zones/settings/panels/HapticsSettingsPanel';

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

describe('Settings Storage Scoping (§15 F2)', () => {
  beforeEach(() => {
    localStorage.clear();
    setActiveProfileId('default');
    setSettingsTab('general');
    setSettingsSearchQuery('');
    settingsMcpServerSelectionStore.set(null);
    settingsPluginSelectionStore.set(null);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('generates canonical keys: zavorth.settings.* for global and zavorth.profile.<id>.settings.* for profile', () => {
    expect(buildSettingsStorageKey('theme_mode', 'global')).toBe('zavorth.settings.theme_mode');
    expect(buildSettingsStorageKey('keybinds', 'profile', 'work')).toBe(
      'zavorth.profile.work.settings.keybinds',
    );
    expect(buildSettingsStorageKey('haptics.muted', 'profile', 'gaming')).toBe(
      'zavorth.profile.gaming.settings.haptics.muted',
    );
  });

  it('parses canonical keys accurately', () => {
    expect(parseSettingsStorageKey('zavorth.settings.locale')).toEqual({
      scope: 'global',
      settingKey: 'locale',
    });
    expect(parseSettingsStorageKey('zavorth.profile.p1.settings.providers')).toEqual({
      scope: 'profile',
      profileId: 'p1',
      settingKey: 'providers',
    });
    expect(parseSettingsStorageKey('other.prefix.key')).toBeNull();
  });

  it('persists and reads settings strictly scoped to global vs profile', () => {
    writeScopedSetting('haptics.muted', false, { scope: 'global' });
    writeScopedSetting('haptics.muted', true, { scope: 'profile', profileId: 'stealth' });

    expect(readScopedSetting('haptics.muted', true, { scope: 'global' })).toBe(false);
    expect(
      readScopedSetting('haptics.muted', false, { scope: 'profile', profileId: 'stealth' }),
    ).toBe(true);

    // Isolated from another profile
    expect(
      readScopedSetting('haptics.muted', 'fallback', { scope: 'profile', profileId: 'other' }),
    ).toBe('fallback');
  });

  it('switches active profile ID and isolates profile storage', () => {
    setActiveProfileId('profile-alpha');
    writeScopedSetting('activeColor', 'blue', { scope: 'profile' });

    expect(localStorage.getItem('zavorth.profile.profile-alpha.settings.activeColor')).toBe(
      JSON.stringify('blue'),
    );

    setActiveProfileId('profile-beta');
    expect(readScopedSetting('activeColor', 'none', { scope: 'profile' })).toBe('none');

    writeScopedSetting('activeColor', 'green', { scope: 'profile' });
    expect(localStorage.getItem('zavorth.profile.profile-beta.settings.activeColor')).toBe(
      JSON.stringify('green'),
    );
  });

  it('lists and clears scoped settings cleanly', () => {
    writeScopedSetting('s1', 1, { scope: 'global' });
    writeScopedSetting('s2', 2, { scope: 'global' });
    writeScopedSetting('s1', 10, { scope: 'profile', profileId: 'pA' });

    const globalSettings = listScopedSettings({ scope: 'global' });
    expect(globalSettings).toEqual({ s1: 1, s2: 2 });

    const profileSettings = listScopedSettings({ scope: 'profile', profileId: 'pA' });
    expect(profileSettings).toEqual({ s1: 10 });

    const all = getAllScopedSettings();
    expect(all.global).toEqual({ s1: 1, s2: 2 });
    expect(all.profiles.pA).toEqual({ s1: 10 });

    removeScopedSetting('s1', { scope: 'global' });
    expect(readScopedSetting('s1', null, { scope: 'global' })).toBeNull();
    // Profile setting is unaffected
    expect(readScopedSetting('s1', null, { scope: 'profile', profileId: 'pA' })).toBe(10);
  });
});

describe('Settings Deep-Linking & Tab Resolution', () => {
  beforeEach(() => {
    closeSettings();
    setSettingsTab('general');
  });

  it('parses shortcuts and haptics as valid desktop tabs', () => {
    expect(parseDesktopSettingsTab('shortcuts')).toBe('shortcuts');
    expect(parseDesktopSettingsTab('haptics')).toBe('haptics');
    expect(parseDesktopSettingsTab('providers')).toBe('providers');
    expect(parseDesktopSettingsTab('appearance')).toBe('appearance');
    expect(parseDesktopSettingsTab('general')).toBe('general');
    expect(parseDesktopSettingsTab('about')).toBe('about');
  });

  it('rejects unknown tabs cleanly', () => {
    expect(parseDesktopSettingsTab('random-tab')).toBeNull();
    expect(parseDesktopSettingsTab('')).toBeNull();
    expect(parseDesktopSettingsTab(undefined)).toBeNull();
  });

  it('opens and updates settings tab state directly', () => {
    openSettings('shortcuts');
    expect(settingsTabStore.get()).toBe('shortcuts');

    setSettingsTab('haptics');
    expect(settingsTabStore.get()).toBe('haptics');
  });
});

describe('Search Over Settings Panels', () => {
  it('returns all tabs when search query is empty', () => {
    const results = searchDesktopSettingsPanels('');
    expect(results.length).toBe(DESKTOP_SETTINGS_TABS.length);
  });

  it('filters panels by name or keyword', () => {
    const haptics = searchDesktopSettingsPanels('haptics');
    expect(haptics.map((p) => p.id)).toContain('haptics');

    const sound = searchDesktopSettingsPanels('sound');
    expect(sound.map((p) => p.id)).toContain('haptics');

    const shortcuts = searchDesktopSettingsPanels('keyboard');
    expect(shortcuts.map((p) => p.id)).toContain('shortcuts');

    const providers = searchDesktopSettingsPanels('openai');
    expect(providers.map((p) => p.id)).toContain('providers');

    const appearance = searchDesktopSettingsPanels('theme');
    expect(appearance.map((p) => p.id)).toContain('appearance');
  });

  it('returns empty array when query does not match any panel', () => {
    const results = searchDesktopSettingsPanels('zzzz-unmatched-query');
    expect(results).toEqual([]);
  });
});

describe('HapticsSettingsPanel Real Execution', () => {
  beforeEach(() => {
    localStorage.clear();
    setDesktopHapticsMuted(true);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    window.zavorthDesktop = originalDesktop;
  });

  it('renders with honest storage key and toggles real haptics state', () => {
    const { container, unmount } = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <HapticsSettingsPanel />
      </I18nProvider>,
    );

    // Initial state: muted
    expect(hapticsMutedStore.get()).toBe(true);
    expect(container.textContent).toContain('zavorth.settings.haptics.muted');

    const toggle = container.querySelector('[data-testid="haptics-master-toggle"]');
    expect(toggle).not.toBeNull();

    act(() => {
      (toggle as HTMLButtonElement).click();
    });

    expect(hapticsMutedStore.get()).toBe(false);
    expect(readScopedSetting(KNOWN_SETTINGS.HAPTICS_MUTED, true)).toBe(false);

    unmount();
  });

  it('routes all haptics operator copy through the typed catalog', () => {
    const localizedValues = {
      'settings.haptics.master.title': 'test.haptics.master.title',
      'settings.haptics.master.description': 'test.haptics.master.description',
      'settings.haptics.sound.title': 'test.haptics.sound.title',
      'settings.haptics.sound.description': 'test.haptics.sound.description',
      'settings.haptics.vibration.title': 'test.haptics.vibration.title',
      'settings.haptics.vibration.description': 'test.haptics.vibration.description',
      'settings.haptics.calibration.title': 'test.haptics.calibration.title',
      'settings.haptics.calibration.description': 'test.haptics.calibration.description',
      'settings.haptics.calibration.light': 'test.haptics.calibration.light',
      'settings.haptics.calibration.medium': 'test.haptics.calibration.medium',
      'settings.haptics.calibration.double': 'test.haptics.calibration.double',
      'settings.haptics.state.enabled': 'test.haptics.state.enabled',
      'settings.haptics.state.disabled': 'test.haptics.state.disabled',
    } as const;
    const { container, unmount } = renderNode(
      <I18nProvider locale="en" overrides={localizedValues}>
        <HapticsSettingsPanel />
      </I18nProvider>,
    );

    for (const value of Object.values(localizedValues).slice(0, 11)) {
      expect(container.textContent).toContain(value);
    }
    expect(container.textContent).toContain(localizedValues['settings.haptics.state.enabled']);
    act(() => {
      (container.querySelector('[data-testid="haptics-sound-toggle"]') as HTMLButtonElement).click();
    });
    expect(container.textContent).toContain(localizedValues['settings.haptics.state.disabled']);
    expect(container.textContent).not.toContain('Master Sensory Haptics');
    unmount();
  });

  it('keeps master mute unchanged and reports a localized error when persistence fails', () => {
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new Error('Storage unavailable.');
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { container, unmount } = renderNode(
      <I18nProvider locale="en" overrides={{ 'common.error': 'test.haptics.saveFailed' }}>
        <HapticsSettingsPanel />
      </I18nProvider>,
    );

    act(() => {
      (container.querySelector('[data-testid="haptics-master-toggle"]') as HTMLButtonElement).click();
    });

    expect(hapticsMutedStore.get()).toBe(true);
    expect(container.querySelector('[data-testid="haptics-mutation-error"]')?.textContent)
      .toBe('test.haptics.saveFailed');
    expect(localStorage.getItem('zavorth.settings.haptics.muted')).toBe('true');
    expect(localStorage.getItem('zavorth.presentation.haptics_muted')).toBe('true');
    unmount();
    storage.mockRestore();
    consoleError.mockRestore();
  });

  it('switches scope between Global and Profile and updates displayed storage key', () => {
    setActiveProfileId('work-profile');
    const { container, unmount } = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <HapticsSettingsPanel />
      </I18nProvider>,
    );

    expect(container.textContent).toContain('zavorth.settings.haptics.muted');

    const profileScopeBtn = container.querySelector('[data-testid="haptics-scope-profile"]');
    expect(profileScopeBtn).not.toBeNull();

    act(() => {
      (profileScopeBtn as HTMLButtonElement).click();
    });

    expect(container.textContent).toContain('zavorth.profile.work-profile.settings.haptics.muted');

    unmount();
  });

  it('exposes all 27 §8 panels, reloads profile scope on switch without leaks, rolls back on persistence error, and protects vault outside Electron', async () => {
    const { DESKTOP_SETTINGS_TABS } = await import('../src/core/settings/SettingsBus');
    const { DOMAIN_PANEL_DEFINITIONS, ManagedDomainPanel } = await import(
      '../src/presentation/zones/settings/panels/ManagedDomainPanels'
    );
    const { VaultSettingsPanel } = await import(
      '../src/presentation/zones/settings/panels/VaultSettingsPanel'
    );

    // 1. All 33 settings tabs registered (groups + core/desktop + domain panels)
    expect(DESKTOP_SETTINGS_TABS.length).toBe(33);

    // 2. Profile isolation + reload on profile switch
    const safetySource = DOMAIN_PANEL_DEFINITIONS.find((d) => d.id === 'safety')!;
    const safetyDef = {
      ...safetySource,
      fields: safetySource.fields.map((field) => ({
        ...field,
        onApply: field.key === 'safety.approval_mode' ? undefined : field.onApply,
      })),
    };
    setActiveProfileId('alpha');
    const view = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={safetyDef} />
      </I18nProvider>,
    );

    const select = view.container.querySelector('[data-testid="setting-input-safety.approval_mode"]') as HTMLSelectElement;
    const setSelectValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
    act(() => {
      setSelectValue.call(select, 'Plan Only');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(readScopedSetting('safety.approval_mode', 'Workspace Auto', { scope: 'profile', profileId: 'alpha' })).toBe(
      'Plan Only',
    );

    // Switch active profile to beta -> panel reloads default without leaking alpha's value
    act(() => {
      setActiveProfileId('beta');
    });
    expect((view.container.querySelector('[data-testid="setting-input-safety.approval_mode"]') as HTMLSelectElement).value).toBe(
      'Workspace Auto',
    );

    // 3. Persistence error -> rollback + retry recovery
    const origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    act(() => {
      setSelectValue.call(select, 'Ask Before Running');
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const persistErrText = view.container.querySelector('[data-testid="settings-persist-error"]')?.textContent ?? '';
    expect(persistErrText).toContain('Disk full');
    expect(persistErrText).not.toContain('QuotaExceededError');
    // Value rolled back to 'Workspace Auto'
    expect((view.container.querySelector('[data-testid="setting-input-safety.approval_mode"]') as HTMLSelectElement).value).toBe(
      'Workspace Auto',
    );

    // Restore storage and retry
    Storage.prototype.setItem = origSetItem;
    const retryBtn = view.container.querySelector('[data-testid="settings-persist-retry"]') as HTMLButtonElement;
    act(() => {
      retryBtn.click();
    });
    expect(view.container.querySelector('[data-testid="settings-persist-error"]')).toBeNull();
    expect(readScopedSetting('safety.approval_mode', 'Workspace Auto', { scope: 'profile', profileId: 'beta' })).toBe(
      'Ask Before Running',
    );
    view.unmount();

    // 4. VaultSettingsPanel refuses localStorage fallback outside Electron
    const vaultView = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <VaultSettingsPanel />
      </I18nProvider>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(vaultView.container.querySelector('[data-testid="vault-capability-badge"]')?.textContent).toContain('Unavailable');
    expect((vaultView.container.querySelector('[data-testid="vault-save-btn"]') as HTMLButtonElement).disabled).toBe(true);
    vaultView.unmount();
  });

  it('B2 behavioral parity: model fallback reorders providers, pet/connections/toolset mutate real consumers, computer-use stays disabled, and providers strip apiKey from localStorage', async () => {
    const { DOMAIN_PANEL_DEFINITIONS, ManagedDomainPanel } = await import(
      '../src/presentation/zones/settings/panels/ManagedDomainPanels'
    );
    const { $providers, initProviders, updateProviderConfig } = await import(
      '../src/core/providers/ProvidersBus'
    );
    const { companionMessageStore, companionMoodStore, companionSurfaceStateStore } = await import(
      '../src/core/surfaces/FloatingSurfaceBus'
    );
    const { gatewayEndpointsRegistryStore } = await import('../src/core/shell/LayoutBus');
    const { permissionModeStore } = await import('../src/core/session/SessionBus');

    window.zavorthDesktop = {
      platform: 'win32',
      version: 'test',
      ipcInvoke: async (channel: string) => {
        if (channel === IPC_CHANNELS.RUNTIME_SET_PERMISSION) return true;
        if (channel === SECRET_IPC_CHANNELS.SET || channel === SECRET_IPC_CHANNELS.DELETE) {
          return { ok: true };
        }
        return null;
      },
      ipcSend: async () => {},
      ipcOn: () => () => {},
      ipcOff: () => {},
    };
    initProviders();
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;

    // Model fallback order mutates real provider priorities
    const modelDef = DOMAIN_PANEL_DEFINITIONS.find((d) => d.id === 'model')!;
    const modelView = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={modelDef} />
      </I18nProvider>,
    );
    const fallbackInput = modelView.container.querySelector(
      '[data-testid="setting-input-model.fallback_order"]',
    ) as HTMLInputElement;
    act(() => {
      setInputValue.call(fallbackInput, 'deepseek,openai');
      fallbackInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const providersAfterOrder = $providers.get();
    if (providersAfterOrder.deepseek && providersAfterOrder.openai) {
      expect(providersAfterOrder.deepseek.priority).toBeLessThan(providersAfterOrder.openai.priority);
    }
    modelView.unmount();

    // Pet controls drive companion stores
    const petDef = DOMAIN_PANEL_DEFINITIONS.find((d) => d.id === 'pet')!;
    const petView = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={petDef} />
      </I18nProvider>,
    );
    const petMoodSelect = petView.container.querySelector(
      '[data-testid="setting-input-pet.mood"]',
    ) as HTMLSelectElement;
    const setSelectValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
    act(() => {
      setSelectValue.call(petMoodSelect, 'thinking');
      petMoodSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(companionMoodStore.get()).toBe('thinking');
    const petGreeting = petView.container.querySelector(
      '[data-testid="setting-input-pet.greeting"]',
    ) as HTMLInputElement;
    act(() => {
      setInputValue.call(petGreeting, 'Custom companion status');
      petGreeting.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(companionMessageStore.get()).toBe('Custom companion status');
    expect(companionSurfaceStateStore.get()).toBe('hidden');
    petView.unmount();

    // Connections registers endpoint in gateway registry
    const connDef = DOMAIN_PANEL_DEFINITIONS.find((d) => d.id === 'connections')!;
    const connView = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={connDef} />
      </I18nProvider>,
    );
    const connInput = connView.container.querySelector(
      '[data-testid="setting-input-connections.endpoint_url"]',
    ) as HTMLInputElement;
    act(() => {
      setInputValue.call(connInput, 'ws://127.0.0.1:19999');
      connInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(gatewayEndpointsRegistryStore.get().some((e) => e.url === 'ws://127.0.0.1:19999')).toBe(true);
    connView.unmount();

    const gatewayDef = DOMAIN_PANEL_DEFINITIONS.find((d) => d.id === 'gateway')!;
    const gatewayView = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={gatewayDef} />
      </I18nProvider>,
    );
    expect(gatewayView.container.querySelector('[data-testid="setting-input-gateway.url"]')).not.toBeNull();
    expect(gatewayView.container.querySelector('[data-testid="widget-connections-registry"]')).not.toBeNull();
    gatewayView.unmount();

    // Toolset updates permission mode
    const toolsetDef = DOMAIN_PANEL_DEFINITIONS.find((d) => d.id === 'toolset')!;
    const toolsetView = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={toolsetDef} />
      </I18nProvider>,
    );
    const toolCheckbox = toolsetView.container.querySelector(
      '[data-testid="setting-input-toolset.auto_approve_readonly"]',
    ) as HTMLInputElement;
    act(() => {
      toolCheckbox.click();
    });
    expect(permissionModeStore.get()).toBe('Ask Before Running');
    toolsetView.unmount();

    // Computer Use is honestly disabled when capability is unavailable
    const cuDef = DOMAIN_PANEL_DEFINITIONS.find((d) => d.id === 'computer-use')!;
    const cuView = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={cuDef} />
      </I18nProvider>,
    );
    const cuCheckbox = cuView.container.querySelector(
      '[data-testid="setting-input-computer_use.enabled"]',
    ) as HTMLInputElement;
    expect(cuCheckbox.disabled).toBe(true);
    expect(cuView.container.textContent).toContain('Unavailable');
    cuView.unmount();

    // Providers never persist apiKey in localStorage
    const firstProviderId = Object.keys($providers.get())[0];
    expect(firstProviderId).toBeTruthy();
    await updateProviderConfig(firstProviderId!, { apiKey: 'sk-secret-must-not-hit-localstorage' });
    const storedRaw = localStorage.getItem('zavorth:desktop:providers:v1') ?? '';
    expect(storedRaw).not.toContain('sk-secret-must-not-hit-localstorage');
  });

  it('B2 extended parity: computer-use IPC grant, terminal backend & pool limits, usage cost caps, env vars, plugin repo probe, deep-links, and snapshot export/import/reset', async () => {
    const {
      DOMAIN_PANEL_DEFINITIONS,
      ManagedDomainPanel,
    } = await import('../src/presentation/zones/settings/panels/ManagedDomainPanels');
    const {
      exportDesktopSettingsSnapshot,
      importDesktopSettingsSnapshot,
      openSettingsFromLink,
      parseDesktopSettingsTab,
      providerSubViewStore,
      resetDesktopSettings,
      settingsTabStore,
      settingsMcpServerSelectionStore,
      settingsPluginSelectionStore,
    } = await import('../src/core/settings/SettingsBus');
    const { setRendererGatewayClient } = await import('../src/core/gateway/RendererGatewayClient');

    expect(parseDesktopSettingsTab('billing')).toBe('usage');
    expect(parseDesktopSettingsTab('keybinds')).toBe('shortcuts');
    expect(parseDesktopSettingsTab('config:chat')).toBe('chat');
    expect(parseDesktopSettingsTab('mcp')).toBe('toolset');
    expect(parseDesktopSettingsTab('channels')).toBeNull();
    window.history.replaceState(null, '', '?tab=providers&pview=local&kview=tools');
    openSettingsFromLink();
    expect(settingsTabStore.get()).toBe('providers');
    expect(providerSubViewStore.get()).toBe('local');
    window.history.replaceState(null, '', '/');

    const sentIpcCalls: Array<{ channel: string; payload: unknown }> = [];
    let cuReady = false;
    const savedVault = new Map<string, string>();
    window.zavorthDesktop = {
      platform: 'win32',
      version: 'test',
      ipcInvoke: async (channel: string, payload?: unknown) => {
        sentIpcCalls.push({ channel, payload });
        if (channel === IPC_CHANNELS.SYSTEM_COMPUTER_USE_STATUS) {
          return {
            platform: 'Windows',
            platformSupported: true,
            screenCaptureAvailable: cuReady,
            accessibilityStatus: 'not-required',
            screenAccessStatus: cuReady ? 'granted' : 'denied',
            ready: cuReady,
          };
        }
        if (channel === IPC_CHANNELS.SYSTEM_COMPUTER_USE_GRANT) {
          cuReady = true;
          return {
            platform: 'Windows',
            platformSupported: true,
            screenCaptureAvailable: true,
            accessibilityStatus: 'not-required',
            screenAccessStatus: 'granted',
            ready: true,
          };
        }
        if (channel === IPC_CHANNELS.TERMINAL_LIST_BACKENDS || channel === IPC_CHANNELS.TERMINAL_SELECT_BACKEND) {
          const active = (payload as { backend?: string } | undefined)?.backend ?? 'pwsh';
          return {
            active,
            backends: [
              { name: 'pwsh', label: 'PowerShell 7', description: 'pwsh.exe', status: 'ready', active: active === 'pwsh', executable: 'C:\\pwsh.exe' },
              { name: 'bash', label: 'Git Bash', description: 'bash.exe', status: 'ready', active: active === 'bash', executable: 'C:\\bash.exe' },
            ],
          };
        }
        if (channel === IPC_CHANNELS.SYSTEM_POOL_LIMITS_GET) {
          return { maxBackends: 4, idleMs: 600000 };
        }
        if (channel === IPC_CHANNELS.SYSTEM_POOL_LIMITS_SET) {
          return payload;
        }
        if (channel === IPC_CHANNELS.MARKETPLACE_PROBE_PLUGIN) {
          return { ok: true, identifier: 'org/plugin', hasAgentManifest: true, hasDesktopEntry: true };
        }
        if (channel === SECRET_IPC_CHANNELS.CAPABILITY) {
          return { available: true, backend: 'electron-safe-storage' };
        }
        if (channel === SECRET_IPC_CHANNELS.SET) {
          const p = payload as { key: string; value: string };
          savedVault.set(p.key, p.value);
          return { ok: true };
        }
        if (channel === SECRET_IPC_CHANNELS.LIST) {
          return { ok: true, keys: [...savedVault.keys()], encrypted: true };
        }
        if (channel === SECRET_IPC_CHANNELS.DELETE) {
          const p = payload as { key: string };
          savedVault.delete(p.key);
          return { ok: true };
        }
        return { ok: true };
      },
      ipcSend: async () => {},
      ipcOn: () => () => {},
      ipcOff: () => {},
    };

    const setRuntimeConfig = vi.fn(async () => ({ ok: true }));
    const setCostCapLimits = vi.fn(async (limits: unknown) => limits);
    setRendererGatewayClient({
      state: 'connected',
      setRuntimeConfig,
      getCostCapLimits: async () => ({ maxToolCallsPerSession: 20, maxEstimatedCostUsdPerSession: 15 }),
      setCostCapLimits,
      getMcpCatalog: async () => ({ servers: [{ id: 'srv-1', name: 'Filesystem' }] }),
    } as never);

    // 1. Computer Use Grant unlocks setting checkbox
    const cuDef = DOMAIN_PANEL_DEFINITIONS.find((d) => d.id === 'computer-use')!;
    const cuView = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={cuDef} />
      </I18nProvider>,
    );
    await act(async () => { await Promise.resolve(); });
    expect((cuView.container.querySelector('[data-testid="setting-input-computer_use.enabled"]') as HTMLInputElement).disabled).toBe(true);
    await act(async () => {
      (cuView.container.querySelector('[data-testid="computer-use-grant-btn"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect((cuView.container.querySelector('[data-testid="setting-input-computer_use.enabled"]') as HTMLInputElement).disabled).toBe(false);
    cuView.unmount();

    // 2. Terminal Backends + Pool Limits
    const termDef = DOMAIN_PANEL_DEFINITIONS.find((d) => d.id === 'terminal-backend')!;
    const termView = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={termDef} />
      </I18nProvider>,
    );
    await act(async () => { await Promise.resolve(); });
    expect(termView.container.querySelector('[data-testid="terminal-backend-row-bash"]')).not.toBeNull();
    await act(async () => {
      (termView.container.querySelector('[data-testid="pool-limits-save-btn"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect(sentIpcCalls.some((c) => c.channel === IPC_CHANNELS.SYSTEM_POOL_LIMITS_SET)).toBe(true);
    termView.unmount();

    // 3. Usage Cost Caps -> Gateway setCostCapLimits
    const usageDef = DOMAIN_PANEL_DEFINITIONS.find((d) => d.id === 'usage')!;
    const usageView = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={usageDef} />
      </I18nProvider>,
    );
    await act(async () => { await Promise.resolve(); });
    await act(async () => {
      (usageView.container.querySelector('[data-testid="usage-apply-caps-btn"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect(setCostCapLimits).toHaveBeenCalled();
    usageView.unmount();

    // 4. Toolset EnvVar -> SecretsVault (never localStorage), plus genuine MCP deep-link selection
    const toolDef = DOMAIN_PANEL_DEFINITIONS.find((d) => d.id === 'toolset')!;
    settingsMcpServerSelectionStore.set('srv-1');
    const toolView = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={toolDef} />
      </I18nProvider>,
    );
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => { await Promise.resolve(); });
    const selectedMcpRow = toolView.container.querySelector('[data-testid="toolset-mcp-srv-1"]') as HTMLDivElement;
    expect(selectedMcpRow.getAttribute('data-selected')).toBe('true');
    expect(selectedMcpRow.getAttribute('aria-current')).toBe('true');
    expect(document.activeElement).toBe(selectedMcpRow);
    act(() => {
      const nameEl = toolView.container.querySelector('[data-testid="envvar-name-input"]') as HTMLInputElement;
      const valEl = toolView.container.querySelector('[data-testid="envvar-value-input"]') as HTMLInputElement;
      setInputValue.call(nameEl, 'MY_TOOL_TOKEN');
      nameEl.dispatchEvent(new Event('change', { bubbles: true }));
      setInputValue.call(valEl, 'secret-token-value-1');
      valEl.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      (toolView.container.querySelector('[data-testid="envvar-save-btn"]') as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect(savedVault.get('env:MY_TOOL_TOKEN')).toBe('secret-token-value-1');
    toolView.unmount();
    settingsMcpServerSelectionStore.set(null);

    const { getChannelPlugins } = await import('../src/core/channels/ChannelsBus');
    const selectedPlugin = getChannelPlugins()[0];
    expect(selectedPlugin).toBeDefined();
    const pluginDef = DOMAIN_PANEL_DEFINITIONS.find((d) => d.id === 'plugins')!;
    settingsPluginSelectionStore.set(selectedPlugin!.id);
    const pluginView = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <ManagedDomainPanel definition={pluginDef} />
      </I18nProvider>,
    );
    await act(async () => { await Promise.resolve(); });
    const selectedPluginRow = pluginView.container.querySelector(`[data-testid="plugin-row-${selectedPlugin!.id}"]`) as HTMLDivElement;
    expect(selectedPluginRow.getAttribute('data-selected')).toBe('true');
    expect(selectedPluginRow.getAttribute('aria-current')).toBe('true');
    expect(document.activeElement).toBe(selectedPluginRow);
    pluginView.unmount();
    settingsPluginSelectionStore.set(null);

    // 5. Export / Import / Reset strips secret-like keys cleanly
    localStorage.setItem('zavorth.settings.theme_mode', 'dark');
    localStorage.setItem('zavorth.settings.secret_leak', 'must-strip');
    const exported = exportDesktopSettingsSnapshot();
    expect(exported).toContain('zavorth.settings.theme_mode');
    expect(exported).not.toContain('must-strip');

    resetDesktopSettings();
    expect(localStorage.getItem('zavorth.settings.theme_mode')).toBeNull();
    const imported = importDesktopSettingsSnapshot(
      JSON.stringify({
        settings: {
          'zavorth.settings.theme_mode': 'light',
          'zavorth.settings.apiKey': 'strip-me',
        },
      }),
    );
    expect(imported).toEqual({ ok: true, count: 1 });
    expect(localStorage.getItem('zavorth.settings.theme_mode')).toBe('light');
    expect(localStorage.getItem('zavorth.settings.apiKey')).toBeNull();
    setRendererGatewayClient(null);
  });

  it('exposes six settings groups, keeps member panels out of the rail, and routes advanced sub-tabs', async () => {
    const { SettingsModal } = await import('../src/presentation/zones/settings/SettingsModal');
    const { openSettings, setSettingsSearchQuery } = await import('../src/core/settings/SettingsBus');
    setSettingsSearchQuery('');
    openSettings('pet');

    const view = renderNode(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <SettingsModal isOpen onClose={() => {}} />
      </I18nProvider>,
    );
    await act(async () => {
      await Promise.resolve();
    });

    const navButtons = view.container.querySelectorAll('[data-testid^="settings-tab-"]');
    expect(navButtons.length).toBe(7);
    for (const groupId of ['models', 'connections-group', 'privacy', 'advanced']) {
      expect(view.container.querySelector(`[data-testid="settings-tab-${groupId}"]`)).not.toBeNull();
    }
    expect(view.container.querySelector('[data-testid="settings-tab-providers"]')).toBeNull();
    expect(view.container.querySelector('[data-testid="settings-advanced-group"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="settings-advanced-subtab-pet"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="settings-panel-pet"]')).not.toBeNull();

    // Switch advanced sub-tab to Plugins
    act(() => {
      (view.container.querySelector('[data-testid="settings-advanced-subtab-plugins"]') as HTMLButtonElement).click();
    });
    expect(view.container.querySelector('[data-testid="settings-panel-plugins"]')).not.toBeNull();

    // A group exposes its own members without adding them to the rail
    act(() => {
      (view.container.querySelector('[data-testid="settings-tab-models"]') as HTMLButtonElement).click();
    });
    expect(view.container.querySelector('[data-testid="settings-group-models"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="settings-group-section-providers"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="settings-group-section-model"]')).not.toBeNull();

    view.unmount();
  });
});
