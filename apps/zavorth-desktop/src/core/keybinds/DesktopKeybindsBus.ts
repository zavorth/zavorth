import { atom } from 'nanostores';
import {
  defaultActionRegistry,
  initializeDefaultActions,
  type ActionCategory,
  type ActionHandler,
  type RegisteredAction,
} from '@zavorth/core';
import {
  readScopedSetting,
  writeScopedSetting,
  KNOWN_SETTINGS,
} from '../settings/ScopedSettingsStore';

export const KEYBINDS_STORAGE_KEY = 'zavorth.presentation.keybinds';

function readStoredOverrides(): Record<string, readonly string[]> {
  const parsed = readScopedSetting<Record<string, readonly string[]>>(
    KNOWN_SETTINGS.KEYBINDS,
    {},
    { legacyKey: KEYBINDS_STORAGE_KEY },
  );
  if (!parsed || typeof parsed !== 'object') return {};
  const result: Record<string, readonly string[]> = {};
  for (const [key, val] of Object.entries(parsed)) {
    if (Array.isArray(val)) {
      result[key] = val.filter((item): item is string => typeof item === 'string');
    }
  }
  return result;
}

function persistOverrides(overrides: Record<string, readonly string[]>): void {
  writeScopedSetting(KNOWN_SETTINGS.KEYBINDS, overrides, {
    legacyKey: KEYBINDS_STORAGE_KEY,
    syncLegacyKey: true,
  });
}

export const keybindsVersionStore = atom<number>(0);
export const contributedKeybindsStore = atom<readonly RegisteredAction[]>([]);

let registrySubscribed = false;

export function initDesktopKeybinds(): void {
  initializeDefaultActions();

  if (!registrySubscribed) {
    registrySubscribed = true;
    defaultActionRegistry.subscribe(() => {
      keybindsVersionStore.set(keybindsVersionStore.get() + 1);
      contributedKeybindsStore.set(defaultActionRegistry.listContributed());
    });
  }

  const stored = readStoredOverrides();
  defaultActionRegistry.applyOverrides(stored);
  contributedKeybindsStore.set(defaultActionRegistry.listContributed());
}

/**
 * Rebinds an action to new combos, persists overrides, and returns conflicting action IDs.
 */
export function rebindDesktopAction(id: string, combos: readonly string[]): readonly string[] {
  const conflicts = defaultActionRegistry.rebind(id, combos);
  persistOverrides(defaultActionRegistry.exportOverrides());
  return conflicts;
}

/**
 * Resets a single action to its built-in default combos and persists.
 */
export function resetDesktopAction(id: string): void {
  defaultActionRegistry.resetBinding(id);
  persistOverrides(defaultActionRegistry.exportOverrides());
}

/**
 * Resets all actions to built-in defaults and clears persisted overrides.
 */
export function resetAllDesktopActions(): void {
  for (const action of defaultActionRegistry.list()) {
    defaultActionRegistry.resetBinding(action.id);
  }
  persistOverrides({});
}

/**
 * Registers a contributed action (first-class, rebindable, persisted).
 */
export function registerContributedKeybind(
  def: {
    readonly id: string;
    readonly label: string;
    readonly category?: ActionCategory;
    readonly defaults?: readonly string[];
  },
  handler: ActionHandler
): RegisteredAction {
  const registered = defaultActionRegistry.registerContributed(
    {
      id: def.id,
      label: def.label,
      category: def.category ?? 'view',
      defaults: def.defaults ?? [],
    },
    handler
  );
  const stored = readStoredOverrides();
  const override = stored[def.id];
  if (override) {
    defaultActionRegistry.rebind(def.id, override);
  }
  return registered;
}
