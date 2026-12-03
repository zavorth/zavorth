import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC_CHANNELS } from '../../../../electron/bridge/IpcContracts.js';
import { desktopBridge } from '../../bridge/DesktopBridge.js';
import {
  DEFAULT_DESKTOP_PREFERENCES,
  DESKTOP_PREFERENCES_STORAGE_KEY,
  desktopPreferencesStore,
  initializeDesktopPreferences,
  readStoredDesktopPreferences,
  resetDesktopPreferences,
  updateDesktopPreferences,
} from '../DesktopPreferencesBus.js';
import {
  DEFAULT_KEYBINDINGS,
  KEYBINDINGS_STORAGE_KEY,
  extractKeybindingFromEvent,
  findKeybindingConflicts,
  keybindingsStore,
  matchesKeybinding,
  readStoredKeybindings,
  resetAllKeybindings,
  resetKeybinding,
  updateKeybinding,
} from '../KeybindingsBus.js';

interface MemoryStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  clear: () => void;
}

function createMemoryStorage(): MemoryStorage {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe('Block H preferences, keybindings, and DesktopBridge', () => {
  const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let memoryStorage: MemoryStorage;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: {
        localStorage: memoryStorage,
      },
    });
    keybindingsStore.set(DEFAULT_KEYBINDINGS);
    desktopPreferencesStore.set(DEFAULT_DESKTOP_PREFERENCES);
  });

  afterEach(() => {
    if (originalWindowDescriptor) {
      Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  });

  describe('KeybindingsBus', () => {
    it('detects no conflicts on default keybindings', () => {
      const conflicts = findKeybindingConflicts(DEFAULT_KEYBINDINGS);
      expect(conflicts).toEqual({
        commandPalette: null,
        newSession: null,
        toggleRightPanel: null,
        openSettings: null,
      });
    });

    it('detects symmetric conflicts when two actions share the same combo', () => {
      const updated = updateKeybinding('newSession', DEFAULT_KEYBINDINGS.commandPalette);
      const conflicts = findKeybindingConflicts(updated);

      expect(conflicts.commandPalette).toBe('newSession');
      expect(conflicts.newSession).toBe('commandPalette');
      expect(conflicts.toggleRightPanel).toBeNull();
      expect(conflicts.openSettings).toBeNull();
    });

    it('persists updated keybindings and resets individual or all bindings', () => {
      updateKeybinding('openSettings', {
        key: 'P',
        ctrlOrMeta: true,
        shift: true,
        alt: false,
      });

      const persisted = readStoredKeybindings();
      expect(persisted.openSettings).toEqual({
        key: 'p',
        ctrlOrMeta: true,
        shift: true,
        alt: false,
      });

      resetKeybinding('openSettings');
      expect(keybindingsStore.get().openSettings).toEqual(DEFAULT_KEYBINDINGS.openSettings);

      updateKeybinding('commandPalette', {
        key: 'j',
        ctrlOrMeta: true,
        shift: false,
        alt: false,
      });
      resetAllKeybindings();
      expect(keybindingsStore.get()).toEqual(DEFAULT_KEYBINDINGS);
      expect(JSON.parse(memoryStorage.getItem(KEYBINDINGS_STORAGE_KEY) ?? '{}')).toEqual(
        DEFAULT_KEYBINDINGS,
      );
    });

    it('falls back to defaults when stored keybindings JSON is corrupted', () => {
      memoryStorage.setItem(KEYBINDINGS_STORAGE_KEY, '{not-valid-json');
      expect(readStoredKeybindings()).toEqual(DEFAULT_KEYBINDINGS);
    });

    it('extracts and matches keyboard events accurately', () => {
      const combo = extractKeybindingFromEvent({
        key: 'K',
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      });
      expect(combo).toEqual({
        key: 'k',
        ctrlOrMeta: true,
        shift: false,
        alt: false,
      });

      expect(
        extractKeybindingFromEvent({
          key: 'Control',
          ctrlKey: true,
          metaKey: false,
          shiftKey: false,
          altKey: false,
        }),
      ).toBeNull();

      expect(
        matchesKeybinding(
          { key: 'k', ctrlKey: false, metaKey: true, shiftKey: false, altKey: false },
          DEFAULT_KEYBINDINGS.commandPalette,
        ),
      ).toBe(true);
    });
  });

  describe('DesktopPreferencesBus', () => {
    it('persists desktop preferences and restores them on read/init', () => {
      const next = updateDesktopPreferences({
        windowMaterial: 'mica',
        backgroundNotifications: false,
        confirmCloseWithActiveTasks: false,
      });

      expect(next).toEqual({
        windowMaterial: 'mica',
        backgroundNotifications: false,
        confirmCloseWithActiveTasks: false,
      });

      const stored = readStoredDesktopPreferences();
      expect(stored).toEqual(next);

      desktopPreferencesStore.set(DEFAULT_DESKTOP_PREFERENCES);
      const initialized = initializeDesktopPreferences();
      expect(initialized).toEqual(next);
    });

    it('resets preferences to defaults and falls back on invalid storage', () => {
      updateDesktopPreferences({ windowMaterial: 'acrylic' });
      const reset = resetDesktopPreferences();
      expect(reset).toEqual(DEFAULT_DESKTOP_PREFERENCES);
      expect(JSON.parse(memoryStorage.getItem(DESKTOP_PREFERENCES_STORAGE_KEY) ?? '{}')).toEqual(
        DEFAULT_DESKTOP_PREFERENCES,
      );

      memoryStorage.setItem(
        DESKTOP_PREFERENCES_STORAGE_KEY,
        JSON.stringify({ windowMaterial: 'invalid-material', backgroundNotifications: 'nope' }),
      );
      expect(readStoredDesktopPreferences()).toEqual(DEFAULT_DESKTOP_PREFERENCES);
    });
  });

  describe('DesktopBridge native finish helpers', () => {
    it('gracefully no-ops when isElectron is false', async () => {
      expect(desktopBridge.isElectron).toBe(false);

      await expect(desktopBridge.setWindowMaterial('mica')).resolves.toBeUndefined();
      await expect(
        desktopBridge.showDesktopNotification({ title: 'Done', body: 'Task completed.' }),
      ).resolves.toBeUndefined();
      await expect(
        desktopBridge.syncCloseGuard({ hasActiveTasks: true, confirmOnClose: true }),
      ).resolves.toBeUndefined();
    });

    it('forwards IPC invocations when zavorthDesktop preload API is present', async () => {
      const ipcInvoke = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        writable: true,
        value: {
          localStorage: memoryStorage,
          zavorthDesktop: {
            platform: 'win32',
            ipcInvoke,
            ipcSend: vi.fn().mockResolvedValue(undefined),
            ipcOn: vi.fn(() => () => {}),
            ipcOff: vi.fn(),
          },
        },
      });

      expect(desktopBridge.isElectron).toBe(true);

      await desktopBridge.setWindowMaterial('acrylic');
      await desktopBridge.showDesktopNotification({ title: 'Zavorth', body: 'Build complete' });
      await desktopBridge.syncCloseGuard({ hasActiveTasks: true, confirmOnClose: true });

      expect(ipcInvoke).toHaveBeenNthCalledWith(1, IPC_CHANNELS.WINDOW_SET_MATERIAL, 'acrylic');
      expect(ipcInvoke).toHaveBeenNthCalledWith(2, IPC_CHANNELS.NOTIFY_SHOW, {
        title: 'Zavorth',
        body: 'Build complete',
      });
      expect(ipcInvoke).toHaveBeenNthCalledWith(3, IPC_CHANNELS.WINDOW_SET_ACTIVE_TASKS, {
        hasActiveTasks: true,
        confirmOnClose: true,
      });
    });
  });
});
