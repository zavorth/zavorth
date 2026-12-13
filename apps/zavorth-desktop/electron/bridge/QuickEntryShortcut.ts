import type { QuickEntryHostStatus } from '../../src/core/contracts/IpcContracts.js';

export interface QuickEntryShortcutPreferences {
  readonly enabled: boolean;
  readonly shortcut: string;
}

export interface QuickEntryShortcutUpdate {
  readonly enabled?: boolean;
  readonly shortcut?: string;
}

export interface QuickEntryShortcutPort {
  readonly register: (shortcut: string, onActivate: () => void) => boolean;
  readonly unregister: (shortcut: string) => void;
  readonly isRegistered: (shortcut: string) => boolean;
}

function isRegistered(port: QuickEntryShortcutPort | null, shortcut: string): boolean {
  if (!port || !shortcut) return false;
  try {
    return port.isRegistered(shortcut);
  } catch {
    return false;
  }
}

function register(
  port: QuickEntryShortcutPort,
  shortcut: string,
  onActivate: () => void,
): boolean {
  try {
    return port.register(shortcut, onActivate) && isRegistered(port, shortcut);
  } catch {
    return false;
  }
}

function unregister(port: QuickEntryShortcutPort, shortcut: string): boolean {
  try {
    port.unregister(shortcut);
  } catch {
    return false;
  }
  return !isRegistered(port, shortcut);
}

/** Returns the persisted preference together with the accelerator state reported by Electron. */
export function getQuickEntryShortcutStatus(
  current: QuickEntryShortcutPreferences,
  port: QuickEntryShortcutPort | null,
): QuickEntryHostStatus {
  const registered = current.enabled && isRegistered(port, current.shortcut);
  return {
    enabled: current.enabled,
    shortcut: current.shortcut,
    registered,
    ...(current.enabled && !registered
      ? { errorCode: port ? 'quick_entry.registration_failed' as const : 'quick_entry.unavailable' as const }
      : {}),
  };
}

/**
 * Applies a shortcut replacement before persisting it. A failed update leaves the previous
 * preference intact and reports whether restoring its registration also failed.
 */
export function applyQuickEntryShortcutUpdate(input: {
  readonly current: QuickEntryShortcutPreferences;
  readonly update: QuickEntryShortcutUpdate;
  readonly port: QuickEntryShortcutPort | null;
  readonly onActivate: () => void;
  readonly persist: (next: QuickEntryShortcutPreferences) => void;
}): QuickEntryHostStatus {
  const { current, update, port, onActivate, persist } = input;
  const next: QuickEntryShortcutPreferences = {
    enabled: typeof update.enabled === 'boolean' ? update.enabled : current.enabled,
    shortcut: update.shortcut?.trim() || current.shortcut,
  };
  const currentStatus = () => getQuickEntryShortcutStatus(current, port);
  if (next.enabled && !port) {
    return { ...currentStatus(), errorCode: 'quick_entry.unavailable' };
  }

  const previousRegistered = isRegistered(port, current.shortcut);
  let registrationAttempted = false;
  let registeredNext = false;

  const rollbackRegistration = (): boolean => {
    if (!port) return false;
    let restored = true;
    if (registrationAttempted && (next.shortcut !== current.shortcut || !previousRegistered)) {
      restored = unregister(port, next.shortcut) && restored;
    }
    if (previousRegistered && !isRegistered(port, current.shortcut)) {
      restored = register(port, current.shortcut, onActivate) && restored;
    }
    return restored;
  };

  if (next.enabled) {
    if (next.shortcut !== current.shortcut || !previousRegistered) {
      registrationAttempted = true;
      registeredNext = register(port!, next.shortcut, onActivate);
      if (!registeredNext) {
        const restored = !isRegistered(port, next.shortcut) || unregister(port!, next.shortcut);
        return {
          ...currentStatus(),
          errorCode: restored ? 'quick_entry.registration_failed' : 'quick_entry.rollback_failed',
        };
      }
    }
    if (next.shortcut !== current.shortcut && previousRegistered && !unregister(port!, current.shortcut)) {
      const errorCode = rollbackRegistration()
        ? 'quick_entry.registration_failed'
        : 'quick_entry.rollback_failed';
      return { ...currentStatus(), errorCode };
    }
  } else if (previousRegistered && !unregister(port!, current.shortcut)) {
    return { ...currentStatus(), errorCode: 'quick_entry.registration_failed' };
  }

  try {
    persist(next);
  } catch {
    const errorCode = rollbackRegistration()
      ? 'quick_entry.persistence_failed'
      : 'quick_entry.rollback_failed';
    return { ...currentStatus(), errorCode };
  }

  const nextStatus = getQuickEntryShortcutStatus(next, port);
  return nextStatus.errorCode
    ? nextStatus
    : { enabled: next.enabled, shortcut: next.shortcut, registered: nextStatus.registered };
}
