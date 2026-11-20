import { describe, it, expect, beforeEach } from 'vitest';
import {
  parseDesktopSettingsTab,
  readSettingsTargetFromLocation,
  openSettings,
  openSettingsFromLink,
  closeSettings,
  setSettingsTab,
  loadSystemInfo,
  settingsTabStore,
  settingsNoticeStore,
  systemInfoStore,
  systemInfoStatusStore,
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
  KNOWN_SETTINGS,
  DESKTOP_SETTINGS_TABS,
} from '../../../apps/zavorth-desktop/src/core/settings/SettingsBus';
import {
  customThemeStore,
  syncThemeWithUi,
} from '../../../apps/zavorth-desktop/src/core/theme/CustomThemeBus';
import { activeSurfaceStore } from '../../../apps/zavorth-desktop/src/core/shell/SurfaceBus';
import type { ThemePaintState, ThemeSkin } from '@zavorth/ui';

describe('SettingsBus', () => {
  beforeEach(() => {
    closeSettings();
    settingsTabStore.set('general');
    settingsNoticeStore.set(null);
    setSettingsSearchQuery('');
    setActiveProfileId('default');
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  describe('parseDesktopSettingsTab', () => {
    it('parses valid standard and extra tabs correctly', () => {
      expect(parseDesktopSettingsTab('general')).toBe('general');
      expect(parseDesktopSettingsTab('appearance')).toBe('appearance');
      expect(parseDesktopSettingsTab('about')).toBe('about');
      expect(parseDesktopSettingsTab('providers')).toBe('providers');
      expect(parseDesktopSettingsTab('shortcuts')).toBe('shortcuts');
      expect(parseDesktopSettingsTab('haptics')).toBe('haptics');
      expect(parseDesktopSettingsTab('  HAPTICS  ')).toBe('haptics');
      expect(parseDesktopSettingsTab('  SHORTCUTS ')).toBe('shortcuts');
    });

    it('returns null for unknown or empty tabs', () => {
      expect(parseDesktopSettingsTab('')).toBeNull();
      expect(parseDesktopSettingsTab(null)).toBeNull();
      expect(parseDesktopSettingsTab(undefined)).toBeNull();
      expect(parseDesktopSettingsTab('nonexistent')).toBeNull();
      expect(parseDesktopSettingsTab('models')).toBeNull();
      expect(parseDesktopSettingsTab('fake-card')).toBeNull();
    });

    it('includes all registered desktop tabs in DESKTOP_SETTINGS_TABS', () => {
      expect(DESKTOP_SETTINGS_TABS).toContain('general');
      expect(DESKTOP_SETTINGS_TABS).toContain('appearance');
      expect(DESKTOP_SETTINGS_TABS).toContain('providers');
      expect(DESKTOP_SETTINGS_TABS).toContain('shortcuts');
      expect(DESKTOP_SETTINGS_TABS).toContain('haptics');
      expect(DESKTOP_SETTINGS_TABS).toContain('about');
    });
  });

  describe('openSettings, closeSettings, and deep-linking', () => {
    it('opens settings surface on target tab', () => {
      openSettings('appearance');
      expect(activeSurfaceStore.get()).toBe('settings');
      expect(settingsTabStore.get()).toBe('appearance');
      expect(settingsNoticeStore.get()).toBeNull();
    });

    it('deep-links to shortcuts tab', () => {
      openSettings('shortcuts');
      expect(activeSurfaceStore.get()).toBe('settings');
      expect(settingsTabStore.get()).toBe('shortcuts');
    });

    it('deep-links to haptics tab', () => {
      openSettings('haptics');
      expect(activeSurfaceStore.get()).toBe('settings');
      expect(settingsTabStore.get()).toBe('haptics');
    });

    it('deep-links to providers tab', () => {
      openSettings('providers');
      expect(activeSurfaceStore.get()).toBe('settings');
      expect(settingsTabStore.get()).toBe('providers');
    });

    it('closes settings surface and restores previous surface', () => {
      openSettings('about');
      expect(activeSurfaceStore.get()).toBe('settings');

      closeSettings();
      expect(activeSurfaceStore.get()).toBe('workspace');
    });

    it('switches settings tab via setSettingsTab', () => {
      setSettingsTab('appearance');
      expect(settingsTabStore.get()).toBe('appearance');
    });
  });

  describe('loadSystemInfo', () => {
    it('loads system info facts and sets status to ready', async () => {
      await loadSystemInfo();
      expect(systemInfoStatusStore.get()).toBe('ready');
      const info = systemInfoStore.get();
      expect(info).not.toBeNull();
      expect(info?.appVersion).toBe('2.0.0');
    });
  });

  describe('ScopedSettingsStore - Global vs Profile storage key scoping (§15 F2)', () => {
    it('builds canonical global keys with zavorth.settings.* prefix', () => {
      expect(buildSettingsStorageKey('theme_mode', 'global')).toBe(
        'zavorth.settings.theme_mode',
      );
      expect(buildSettingsStorageKey('haptics.muted', 'global')).toBe(
        'zavorth.settings.haptics.muted',
      );
      expect(buildSettingsStorageKey('providers', 'global')).toBe(
        'zavorth.settings.providers',
      );
    });

    it('builds canonical profile keys with zavorth.profile.<id>.settings.* pattern', () => {
      expect(buildSettingsStorageKey('keybinds', 'profile', 'work')).toBe(
        'zavorth.profile.work.settings.keybinds',
      );
      expect(buildSettingsStorageKey('providers', 'profile', 'personal')).toBe(
        'zavorth.profile.personal.settings.providers',
      );
      expect(buildSettingsStorageKey('haptics.sound', 'profile', 'coding')).toBe(
        'zavorth.profile.coding.settings.haptics.sound',
      );
    });

    it('uses activeProfileIdStore when profileId is not explicitly provided', () => {
      setActiveProfileId('developer-session');
      expect(buildSettingsStorageKey('locale', 'profile')).toBe(
        'zavorth.profile.developer-session.settings.locale',
      );
    });

    it('parses storage keys accurately into scope, profileId, and settingKey', () => {
      const parsedGlobal = parseSettingsStorageKey('zavorth.settings.theme_skin');
      expect(parsedGlobal).toEqual({
        scope: 'global',
        settingKey: 'theme_skin',
      });

      const parsedProfile = parseSettingsStorageKey(
        'zavorth.profile.agent-007.settings.keybinds',
      );
      expect(parsedProfile).toEqual({
        scope: 'profile',
        profileId: 'agent-007',
        settingKey: 'keybinds',
      });

      expect(parseSettingsStorageKey('random.key')).toBeNull();
      expect(parseSettingsStorageKey('zavorth.other.key')).toBeNull();
    });

    it('reads and writes global settings isolated from profile settings', () => {
      writeScopedSetting('haptics.muted', false, { scope: 'global' });
      writeScopedSetting('haptics.muted', true, {
        scope: 'profile',
        profileId: 'stealth-profile',
      });

      expect(
        readScopedSetting('haptics.muted', true, { scope: 'global' }),
      ).toBe(false);
      expect(
        readScopedSetting('haptics.muted', false, {
          scope: 'profile',
          profileId: 'stealth-profile',
        }),
      ).toBe(true);

      // Other profile gets fallback if not set
      expect(
        readScopedSetting('haptics.muted', false, {
          scope: 'profile',
          profileId: 'audio-profile',
        }),
      ).toBe(false);
    });

    it('handles legacy key fallback and migration seamlessly', () => {
      localStorage.setItem('zavorth.presentation.haptics_muted', 'false');

      const resolved = readScopedSetting(
        KNOWN_SETTINGS.HAPTICS_MUTED,
        true,
        { legacyKey: 'zavorth.presentation.haptics_muted' },
      );
      expect(resolved).toBe(false);
    });

    it('lists and partitions scoped settings accurately', () => {
      writeScopedSetting('theme_mode', 'dark', { scope: 'global' });
      writeScopedSetting('volume', 80, { scope: 'global' });
      writeScopedSetting('theme_mode', 'light', {
        scope: 'profile',
        profileId: 'daytime',
      });

      const globalList = listScopedSettings({ scope: 'global' });
      expect(globalList).toEqual({
        theme_mode: 'dark',
        volume: 80,
      });

      const profileList = listScopedSettings({
        scope: 'profile',
        profileId: 'daytime',
      });
      expect(profileList).toEqual({
        theme_mode: 'light',
      });

      const all = getAllScopedSettings();
      expect(all.global.theme_mode).toBe('dark');
      expect(all.profiles.daytime?.theme_mode).toBe('light');
    });

    it('removes scoped settings cleanly', () => {
      writeScopedSetting('testKey', 'testVal', { scope: 'global' });
      expect(readScopedSetting('testKey', null, { scope: 'global' })).toBe('testVal');

      removeScopedSetting('testKey', { scope: 'global' });
      expect(readScopedSetting('testKey', null, { scope: 'global' })).toBeNull();
    });
  });

  describe('Search filtering over settings panels', () => {
    it('returns all panels when query is empty', () => {
      const all = searchDesktopSettingsPanels('');
      expect(all.length).toBe(6);
      expect(all.map((p) => p.id)).toEqual([
        'general',
        'appearance',
        'providers',
        'shortcuts',
        'haptics',
        'about',
      ]);
    });

    it('filters panels matching keywords and names', () => {
      const hapticsMatch = searchDesktopSettingsPanels('haptic');
      expect(hapticsMatch.map((p) => p.id)).toEqual(['haptics']);

      const vibrationMatch = searchDesktopSettingsPanels('vibration');
      expect(vibrationMatch.map((p) => p.id)).toEqual(['haptics']);

      const shortcutsMatch = searchDesktopSettingsPanels('keyboard');
      expect(shortcutsMatch.map((p) => p.id)).toEqual(['shortcuts']);

      const providersMatch = searchDesktopSettingsPanels('anthropic');
      expect(providersMatch.map((p) => p.id)).toEqual(['providers']);

      const appearanceMatch = searchDesktopSettingsPanels('palette');
      expect(appearanceMatch.map((p) => p.id)).toEqual(['appearance']);

      const generalMatch = searchDesktopSettingsPanels('language');
      expect(generalMatch.map((p) => p.id)).toEqual(['general']);
    });

    it('returns empty array when no panels match query', () => {
      const none = searchDesktopSettingsPanels('xyz-nonexistent-query-123');
      expect(none).toEqual([]);
    });

    it('updates and tracks settingsSearchQueryStore reactively', () => {
      setSettingsSearchQuery('shortcuts');
      expect(settingsSearchQueryStore.get()).toBe('shortcuts');
    });
  });
});

describe('CustomThemeBus reactive synchronization', () => {
  it('syncs theme state changes from ThemeProvider into customThemeStore', () => {
    const mockSkin: ThemeSkin = {
      id: 'nord-frost',
      name: 'Nord Frost',
      labelKey: 'theme.nord' as any,
      descriptionKey: 'theme.nord.description' as any,
      light: {
        canvas: '#eceff4',
        raised: '#e5e9f0',
        border: '#d8dee9',
        foreground: '#2e3440',
        mutedForeground: '#4c566a',
        stroke: '#88c0d0',
      },
      dark: {
        canvas: '#2e3440',
        raised: '#3b4252',
        border: '#434c5e',
        foreground: '#eceff4',
        mutedForeground: '#d8dee9',
        stroke: '#88c0d0',
      },
    };

    const mockPaintState: ThemePaintState = {
      mode: 'dark',
      resolvedMode: 'dark',
      skin: mockSkin,
      isPreviewing: false,
    };

    syncThemeWithUi(mockPaintState);

    const config = customThemeStore.get();
    expect(config.preset).toBe('nord-frost');
    expect(config.mode).toBe('dark');
    expect(config.background).toBe('#2e3440');
    expect(config.foreground).toBe('#eceff4');
    expect(config.accent).toBe('#88c0d0');
  });
});
