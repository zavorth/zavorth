// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider, EN_MESSAGES } from '@zavorth/ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import {
  parseDesktopSettingsTab,
  buildSettingsStorageKey,
  parseSettingsStorageKey,
  readScopedSetting,
  writeScopedSetting,
  removeScopedSetting,
  listScopedSettings,
  getAllScopedSettings,
  activeProfileIdStore,
  setActiveProfileId,
  searchDesktopSettingsPanels,
  settingsSearchQueryStore,
  setSettingsSearchQuery,
  setSettingsTab,
  settingsTabStore,
  openSettings,
  closeSettings,
  DESKTOP_SETTINGS_TABS,
  KNOWN_SETTINGS,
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
});
