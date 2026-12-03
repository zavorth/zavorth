/**
 * Island hotkey bridge port — the renderer-side structural contract with the
 * Electron main process (lane B owns the main implementation).
 *
 * The global `window.zavorthDesktop` declaration does not carry the hotkey
 * methods yet, so this port resolves them through a local structural cast —
 * `src/global.d.ts` stays untouched. Fail-closed by contract: a build without
 * the bridge, or a partial one, reads as "no hotkey settings available".
 */

/** One action row of the `getHotkeys` contract — the registry's live truth. */
export interface IslandHotkeyActionState {
  action: string;
  label: string;
  defaults: string[];
  override: string | null;
  effective: string[];
  registered: string[];
  taken: string[];
}

/** Reply of `getHotkeys` — the whole registry's live state. */
export interface IslandHotkeysState {
  actions: IslandHotkeyActionState[];
}

/** Reply of `setHotkey` (accelerator null = reset to defaults). */
export interface IslandHotkeySetResult {
  ok: boolean;
  error?: 'unknown_action' | 'invalid_accelerator' | 'registration_failed';
  effective?: string[];
  registered?: string[];
  taken?: string[];
}

export interface IslandHotkeyBridgePort {
  getHotkeys(): Promise<IslandHotkeysState>;
  setHotkey(action: string, accelerator: string | null): Promise<IslandHotkeySetResult>;
}

type IslandBridgeWindowShape = {
  zavorthDesktop?: {
    island?: {
      getHotkeys?: () => Promise<IslandHotkeysState>;
      setHotkey?: (action: string, accelerator: string | null) => Promise<IslandHotkeySetResult>;
    };
  };
};

/**
 * Resolves the hotkey bridge from the preload surface. Returns null unless
 * BOTH methods exist — the settings section then renders its honest line
 * instead of a half-working capture flow.
 */
export function resolveIslandHotkeyBridge(): IslandHotkeyBridgePort | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const island = (window as unknown as IslandBridgeWindowShape).zavorthDesktop?.island;
  if (
    !island ||
    typeof island.getHotkeys !== 'function' ||
    typeof island.setHotkey !== 'function'
  ) {
    return null;
  }

  const getHotkeys = island.getHotkeys;
  const setHotkey = island.setHotkey;
  return {
    getHotkeys: () => getHotkeys.call(island),
    setHotkey: (action, accelerator) => setHotkey.call(island, action, accelerator),
  };
}
