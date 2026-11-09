import { describe, expect, it, vi } from 'vitest';
import {
  createCompanionShortcutController,
  normalizeAcceleratorChord,
  DEFAULT_COMPANION_SHORTCUT,
  type GlobalShortcutLike,
} from './companion-shortcut';

function createMockGlobalShortcut(options: { registered?: boolean; throwOnRegister?: boolean } = {}) {
  const held = new Set<string>();
  const isRegisteredMock = vi.fn((acc: string) => held.has(acc) || options.registered === true);
  const registerMock = vi.fn((acc: string, _cb: () => void) => {
    if (options.throwOnRegister) {
      throw new Error('OS Shortcut registration failed');
    }
    if (held.has(acc) || options.registered === true) {
      return false;
    }
    held.add(acc);
    return true;
  });
  const unregisterMock = vi.fn((acc: string) => {
    held.delete(acc);
  });

  const mock: GlobalShortcutLike = {
    isRegistered: isRegisteredMock,
    register: registerMock,
    unregister: unregisterMock,
  };

  return { mock, held, isRegisteredMock, registerMock, unregisterMock };
}

describe('companion-shortcut', () => {
  describe('normalizeAcceleratorChord', () => {
    it('normalizes valid chords with proper casing', () => {
      expect(normalizeAcceleratorChord('alt+space')).toBe('Alt+Space');
      expect(normalizeAcceleratorChord('ctrl+shift+k')).toBe('Ctrl+Shift+K');
      expect(normalizeAcceleratorChord('commandorcontrol+shift+space')).toBe(
        'CommandOrControl+Shift+Space'
      );
    });

    it('returns null for chords missing modifiers', () => {
      expect(normalizeAcceleratorChord('space')).toBeNull();
      expect(normalizeAcceleratorChord('k')).toBeNull();
    });

    it('returns null for invalid keys or empty strings', () => {
      expect(normalizeAcceleratorChord('')).toBeNull();
      expect(normalizeAcceleratorChord('Alt+InvalidKeyName')).toBeNull();
      expect(normalizeAcceleratorChord('UnknownMod+Space')).toBeNull();
    });
  });

  describe('createCompanionShortcutController', () => {
    it('initializes with default unregistered state', () => {
      const { mock } = createMockGlobalShortcut();
      const onTrigger = vi.fn();
      const controller = createCompanionShortcutController(mock, onTrigger);

      expect(controller.current()).toEqual({
        registered: false,
        chord: DEFAULT_COMPANION_SHORTCUT,
        error: null,
      });
    });

    it('successfully registers valid accelerator', () => {
      const { mock, registerMock } = createMockGlobalShortcut();
      const onTrigger = vi.fn();
      const controller = createCompanionShortcutController(mock, onTrigger);

      const result = controller.apply('Alt+Space');

      expect(result).toEqual({
        registered: true,
        chord: 'Alt+Space',
        error: null,
      });
      expect(registerMock).toHaveBeenCalledWith('Alt+Space', onTrigger);
    });

    it('reports invalid error without calling register for malformed chord', () => {
      const { mock, registerMock } = createMockGlobalShortcut();
      const controller = createCompanionShortcutController(mock, vi.fn());

      const result = controller.apply('JustSpace');

      expect(result).toEqual({
        registered: false,
        chord: 'JustSpace',
        error: 'invalid',
      });
      expect(registerMock).not.toHaveBeenCalled();
    });

    it('reports taken error when shortcut is already registered by OS', () => {
      const { mock } = createMockGlobalShortcut({ registered: true });
      const controller = createCompanionShortcutController(mock, vi.fn());

      const result = controller.apply('Alt+Space');

      expect(result).toEqual({
        registered: false,
        chord: 'Alt+Space',
        error: 'taken',
      });
    });

    it('unregisters previous accelerator before registering a new one', () => {
      const { mock, unregisterMock, registerMock } = createMockGlobalShortcut();
      const controller = createCompanionShortcutController(mock, vi.fn());

      controller.apply('Alt+Space');
      controller.apply('Ctrl+Shift+Space');

      expect(unregisterMock).toHaveBeenCalledWith('Alt+Space');
      expect(registerMock).toHaveBeenCalledWith('Ctrl+Shift+Space', expect.any(Function));
    });

    it('releases registration when disabled', () => {
      const { mock, unregisterMock } = createMockGlobalShortcut();
      const controller = createCompanionShortcutController(mock, vi.fn());

      controller.apply('Alt+Space');
      const result = controller.apply('Alt+Space', false);

      expect(result).toEqual({
        registered: false,
        chord: 'Alt+Space',
        error: null,
      });
      expect(unregisterMock).toHaveBeenCalledWith('Alt+Space');
    });

    it('survives an OS level exception thrown by globalShortcut', () => {
      const { mock } = createMockGlobalShortcut({ throwOnRegister: true });
      const controller = createCompanionShortcutController(mock, vi.fn());

      const result = controller.apply('Alt+Space');

      expect(result).toEqual({
        registered: false,
        chord: 'Alt+Space',
        error: 'taken',
      });
    });

    it('unregisters accelerator cleanly on dispose', () => {
      const { mock, unregisterMock } = createMockGlobalShortcut();
      const controller = createCompanionShortcutController(mock, vi.fn());

      controller.apply('Alt+Space');
      controller.dispose();

      expect(unregisterMock).toHaveBeenCalledWith('Alt+Space');
      expect(controller.current().registered).toBe(false);
    });
  });
});
