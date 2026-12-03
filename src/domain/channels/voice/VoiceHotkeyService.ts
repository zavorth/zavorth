/**
 * Voice hotkey service — the owner of the shortcuts the island offers.
 *
 * The registry of the actions, the validation of an accelerator, the rule of
 * the conflict and the resolution of the effective combos all live in the
 * shared contract. This service owns the one thing the contract cannot own:
 * **what the operator chose**, and therefore what the next surface that binds
 * the shortcuts must register with the operating system.
 *
 * The service never touches the operating system. A shortcut that another
 * application already owns is a fact of the machine, and it belongs to the
 * host that binds the shortcuts — the desktop. What the service answers is
 * the domain truth: a chord two island actions cannot share, and a combo that
 * is not a combo at all.
 */

import {
  VOICE_ISLAND_HOTKEY_REGISTRY,
  findVoiceHotkeyConflict,
  isValidVoiceAccelerator,
  isVoiceIslandHotkeyAction,
  labelForVoiceHotkeyAction,
  resolveVoiceHotkeyCombos,
  type VoiceHotkeyActionState,
  type VoiceHotkeyOverrides,
  type VoiceHotkeySetError,
  type VoiceHotkeySetResult,
  type VoiceHotkeyState,
  type VoiceIslandHotkeyAction,
} from '../../../contracts/voice/VoiceHotkeyContract.js';

/**
 * Where the operator's hotkey overrides live.
 *
 * The storage is a port: the runtime keeps the overrides in a file, and a
 * test keeps them in memory. Both answer the same two questions.
 */
export type VoiceHotkeyStorage = {
  /** The persisted overrides. A broken file reads as no overrides. */
  load: () => VoiceHotkeyOverrides;
  /** Persists the overrides. */
  save: (overrides: VoiceHotkeyOverrides) => void;
};

/** The actions the island owns, in the order the registry declares them. */
const VOICE_ISLAND_HOTKEY_ACTIONS = Object.keys(
  VOICE_ISLAND_HOTKEY_REGISTRY,
) as VoiceIslandHotkeyAction[];

/** What a change to one action resolves to, before anything is written. */
type VoiceHotkeyResolution =
  | {
      readonly ok: true;
      readonly action: VoiceIslandHotkeyAction;
      readonly overrides: VoiceHotkeyOverrides;
    }
  | {
      readonly ok: false;
      readonly action: VoiceIslandHotkeyAction | null;
      readonly error: VoiceHotkeySetError;
      readonly taken: readonly string[];
    };

export class VoiceHotkeyService {
  constructor(private readonly storage: VoiceHotkeyStorage) {}

  /**
   * The configured truth: what the operator chose, and what it resolves to.
   *
   * An override **replaces** the built-in candidates entirely, so the answer
   * is either the operator's chord or the defaults — never both.
   */
  public getState(): VoiceHotkeyState {
    const overrides = this.storage.load();

    return {
      actions: VOICE_ISLAND_HOTKEY_ACTIONS.map(
        (action): VoiceHotkeyActionState => ({
          action,
          label: labelForVoiceHotkeyAction(action),
          defaults: [...VOICE_ISLAND_HOTKEY_REGISTRY[action]],
          override: overrides[action] ?? null,
          effective: resolveVoiceHotkeyCombos(action, overrides),
        }),
      ),
    };
  }

  /**
   * Why a change would be refused, or null when it would be accepted.
   *
   * The check writes nothing: a caller that asks whether a change is
   * possible must not change anything by asking.
   */
  public check(action: string, combo: string): VoiceHotkeySetError | null {
    const resolution = this.resolve(action, combo);
    return resolution.ok === false ? resolution.error : null;
  }

  /**
   * Sets the override of one action.
   *
   * The answer is never thrown: an unknown action, a malformed accelerator and
   * a chord another island action already owns are three refusals the caller
   * can explain to the operator.
   */
  public set(action: string, combo: string): VoiceHotkeySetResult {
    const resolution = this.resolve(action, combo);

    if (resolution.ok === false) {
      return {
        ok: false,
        action: resolution.action,
        error: resolution.error,
        taken: resolution.taken,
      };
    }

    this.storage.save({ ...resolution.overrides, [resolution.action]: combo });

    return { ok: true, action: resolution.action, combo, effective: [combo] };
  }

  /** Resolves a change against the current overrides, writing nothing. */
  private resolve(action: string, combo: string): VoiceHotkeyResolution {
    if (!isVoiceIslandHotkeyAction(action)) {
      return { ok: false, action: null, error: 'unknown_action', taken: [] };
    }

    if (!isValidVoiceAccelerator(combo)) {
      return { ok: false, action, error: 'invalid_accelerator', taken: [] };
    }

    const overrides = this.storage.load();
    const taken = findVoiceHotkeyConflict(action, combo, overrides);

    if (taken) {
      return { ok: false, action, error: 'conflict', taken: [taken] };
    }

    return { ok: true, action, overrides };
  }
}
