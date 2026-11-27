import { describe, expect, it, vi } from 'vitest';
import {
  applyQuickEntryShortcutUpdate,
  getQuickEntryShortcutStatus,
  type QuickEntryShortcutPort,
} from '../electron/bridge/QuickEntryShortcut';

function createPort(initial: readonly string[] = []) {
  const registered = new Set(initial);
  const callbacks = new Map<string, () => void>();
  const rejected = new Set<string>();
  const port: QuickEntryShortcutPort = {
    register: vi.fn((shortcut: string, onActivate: () => void) => {
      if (rejected.has(shortcut)) return false;
      registered.add(shortcut);
      callbacks.set(shortcut, onActivate);
      return true;
    }),
    unregister: vi.fn((shortcut: string) => {
      registered.delete(shortcut);
      callbacks.delete(shortcut);
    }),
    isRegistered: (shortcut: string) => registered.has(shortcut),
  };
  return { port, registered, callbacks, rejected };
}

const current = { enabled: true, shortcut: 'CommandOrControl+Shift+Space' } as const;

describe('Quick Entry native shortcut transactions', () => {
  it('reports registration from the authoritative host port', () => {
    const { port } = createPort([current.shortcut]);
    expect(getQuickEntryShortcutStatus(current, port)).toEqual({ ...current, registered: true });
    expect(getQuickEntryShortcutStatus({ ...current, enabled: false }, port)).toEqual({
      ...current,
      enabled: false,
      registered: false,
    });
  });

  it('keeps the working shortcut and preferences when replacement registration is rejected', () => {
    const { port, registered, rejected } = createPort([current.shortcut]);
    rejected.add('CommandOrControl+Shift+K');
    const persist = vi.fn();

    const result = applyQuickEntryShortcutUpdate({
      current,
      update: { shortcut: 'CommandOrControl+Shift+K' },
      port,
      onActivate: () => {},
      persist,
    });

    expect(result).toEqual({ ...current, registered: true, errorCode: 'quick_entry.registration_failed' });
    expect(registered.has(current.shortcut)).toBe(true);
    expect(registered.has('CommandOrControl+Shift+K')).toBe(false);
    expect(persist).not.toHaveBeenCalled();
  });

  it('restores the previous registration when persistence fails after replacement', () => {
    const { port, registered } = createPort([current.shortcut]);
    const nextShortcut = 'CommandOrControl+Shift+K';

    const result = applyQuickEntryShortcutUpdate({
      current,
      update: { shortcut: nextShortcut },
      port,
      onActivate: () => {},
      persist: () => { throw new Error('disk full'); },
    });

    expect(result).toEqual({ ...current, registered: true, errorCode: 'quick_entry.persistence_failed' });
    expect(registered.has(current.shortcut)).toBe(true);
    expect(registered.has(nextShortcut)).toBe(false);
  });

  it('confirms replacement only after persistence and activates through the registered callback', () => {
    const { port, registered, callbacks } = createPort([current.shortcut]);
    const nextShortcut = 'CommandOrControl+Shift+K';
    const persist = vi.fn();
    const onActivate = vi.fn();

    const result = applyQuickEntryShortcutUpdate({
      current,
      update: { shortcut: `  ${nextShortcut}  ` },
      port,
      onActivate,
      persist,
    });

    expect(result).toEqual({ enabled: true, shortcut: nextShortcut, registered: true });
    expect(persist).toHaveBeenCalledExactlyOnceWith({ enabled: true, shortcut: nextShortcut });
    expect(registered.has(current.shortcut)).toBe(false);
    expect(registered.has(nextShortcut)).toBe(true);
    callbacks.get(nextShortcut)?.();
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('does not report success when Electron accepts but does not register the accelerator', () => {
    const port: QuickEntryShortcutPort = {
      register: vi.fn(() => true),
      unregister: vi.fn(),
      isRegistered: vi.fn(() => false),
    };
    const persist = vi.fn();

    const result = applyQuickEntryShortcutUpdate({
      current,
      update: { shortcut: 'CommandOrControl+Shift+K' },
      port,
      onActivate: () => {},
      persist,
    });

    expect(result).toEqual({
      ...current,
      registered: false,
      errorCode: 'quick_entry.registration_failed',
    });
    expect(persist).not.toHaveBeenCalled();
  });

  it('reports rollback failure when the previous accelerator cannot be restored', () => {
    const { port, registered, rejected } = createPort([current.shortcut]);
    const nextShortcut = 'CommandOrControl+Shift+K';
    rejected.add(current.shortcut);

    const result = applyQuickEntryShortcutUpdate({
      current,
      update: { shortcut: nextShortcut },
      port,
      onActivate: () => {},
      persist: () => { throw new Error('disk full'); },
    });

    expect(result).toEqual({
      ...current,
      registered: false,
      errorCode: 'quick_entry.rollback_failed',
    });
    expect(registered.size).toBe(0);
  });

  it('disables and unregisters the previous shortcut without requiring registration support', () => {
    const { port, registered } = createPort([current.shortcut]);
    const persist = vi.fn();
    const result = applyQuickEntryShortcutUpdate({
      current,
      update: { enabled: false },
      port,
      onActivate: () => {},
      persist,
    });

    expect(result).toEqual({ enabled: false, shortcut: current.shortcut, registered: false });
    expect(registered.size).toBe(0);
    expect(persist).toHaveBeenCalledExactlyOnceWith({ enabled: false, shortcut: current.shortcut });
  });
});
