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
  });

  describe('parseDesktopSettingsTab', () => {
    it('parses valid tabs correctly', () => {
      expect(parseDesktopSettingsTab('general')).toBe('general');
      expect(parseDesktopSettingsTab('appearance')).toBe('appearance');
      expect(parseDesktopSettingsTab('about')).toBe('about');
      expect(parseDesktopSettingsTab('  APPEARANCE  ')).toBe('appearance');
    });

    it('returns null for unknown or empty tabs', () => {
      expect(parseDesktopSettingsTab('')).toBeNull();
      expect(parseDesktopSettingsTab(null)).toBeNull();
      expect(parseDesktopSettingsTab(undefined)).toBeNull();
      expect(parseDesktopSettingsTab('nonexistent')).toBeNull();
      expect(parseDesktopSettingsTab('models')).toBeNull();
      expect(parseDesktopSettingsTab('fake-card')).toBeNull();
    });
  });

  describe('openSettings and closeSettings', () => {
    it('opens settings surface on target tab', () => {
      openSettings('appearance');
      expect(activeSurfaceStore.get()).toBe('settings');
      expect(settingsTabStore.get()).toBe('appearance');
      expect(settingsNoticeStore.get()).toBeNull();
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
