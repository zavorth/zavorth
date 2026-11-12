/**
 * Hotkey bridge — the global shortcuts of the island.
 *
 * The island owns named actions, and every action it owns has default
 * candidate combos the operator can override. The override is **exclusive**:
 * a valid override replaces the defaults entirely, so a user who rebinds
 * away from a chord stops owning it — the historical override-plus-defaults
 * chain kept the default registered next to the custom combo and collided
 * no matter what the user picked.
 *
 * The registry of the actions, the validation, the resolution and the
 * persistence live in the **runtime**: the desktop asks the owner what to
 * register and tells it what the operator chose. There is one truth about a
 * shortcut, and it is the same truth the agent sees when it changes one from
 * the chat. The operating system is a **port** here, so the registration is
 * provable without booting Electron.
 */

import type { IslandHotkeyAction, IslandHotkeyActionState, IslandHotkeysState, IslandHotkeySetResult } from './IpcContracts.js';
import type { VoiceHotkeyOwnerPort } from './VoiceHotkeyRuntime.js';

export type {
  IslandHotkeyAction,
  IslandHotkeyActionState,
  IslandHotkeysState,
  IslandHotkeySetResult,
};

/** The global shortcuts of the operating system, as the bridge uses them. */
export type GlobalShortcutPort = {
  register: (accelerator: string, callback: () => void) => boolean;
  unregister: (accelerator: string) => void;
  isRegistered: (accelerator: string) => boolean;
};

export type HotkeyBridgeOptions = {
  /** The global shortcuts of the operating system. */
  shortcuts: GlobalShortcutPort;
  /** The owner of the shortcuts — the runtime, in the desktop. */
  owner: VoiceHotkeyOwnerPort;
  /** What each action does when the operator presses it. */
  onAction?: (action: IslandHotkeyAction) => void;
};

/**
 * The live controller of the island shortcuts.
 *
 * It owns the registration and the truth about what the operating system
 * accepted — and it only ever unregisters the combos it registered itself,
 * so a shortcut owned by another part of the app is never taken away by a
 * cleanup.
 */
export class HotkeyBridge {
  private readonly shortcuts: GlobalShortcutPort;
  private readonly owner: VoiceHotkeyOwnerPort;
  private readonly onAction: (action: IslandHotkeyAction) => void;
  private readonly registered = new Map<IslandHotkeyAction, string[]>();

  constructor(options: HotkeyBridgeOptions) {
    this.shortcuts = options.shortcuts;
    this.owner = options.owner;
    this.onAction = options.onAction ?? (() => undefined);
  }

  /** Registers every action with the operating system. */
  public registerAll(): void {
    for (const action of this.owner.actions()) {
      const accepted: string[] = [];
      for (const combo of this.effectiveCombos(action)) {
        if (this.shortcuts.register(combo, () => {
          this.onAction(action);
        })) {
          accepted.push(combo);
        }
      }
      this.registered.set(action, accepted);
    }
  }

  /** Unregisters only the combos this bridge registered. */
  public unregisterAll(): void {
    for (const combos of this.registered.values()) {
      for (const combo of combos) {
        this.shortcuts.unregister(combo);
      }
    }
    this.registered.clear();
  }

  /**
   * Sets a new override for an action.
   *
   * The new combo is registered **before** the old one is released: a combo
   * another application already owns must not cost the operator the shortcut
   * they were using. The runtime is asked last, so the file never claims a
   * shortcut the machine does not have.
   */
  public set(action: IslandHotkeyAction, combo: string): IslandHotkeySetResult {
    const refusal = this.owner.check(action, combo);

    if (refusal === 'unknown_action') {
      return { ok: false, error: 'unknown_action' };
    }
    if (refusal === 'invalid_accelerator') {
      return { ok: false, error: 'invalid_accelerator' };
    }
    if (refusal === 'conflict') {
      return { ok: false, error: 'conflict', taken: [combo] };
    }

    const accepted = this.shortcuts.register(combo, () => {
      this.onAction(action);
    });
    if (!accepted) {
      return { ok: false, error: 'registration_failed', taken: [combo] };
    }

    if (!this.owner.write(action, combo)) {
      this.shortcuts.unregister(combo);
      return { ok: false, error: 'registration_failed', taken: [combo] };
    }

    for (const previous of this.registered.get(action) ?? []) {
      this.shortcuts.unregister(previous);
    }
    this.registered.set(action, [combo]);

    return {
      ok: true,
      effective: [combo],
      registered: [combo],
      taken: [],
    };
  }

  /**
   * Re-applies what the owner says, after a change made elsewhere.
   *
   * The agent can change a shortcut from the chat, and the desktop is another
   * process: it learns about it by watching the runtime's file. The new
   * combos are registered before the old ones are released, and the old ones
   * are only released once the new ones are live — a chord the operating
   * system refuses must not cost the operator the shortcut they were using.
   */
  public refresh(): void {
    const state = this.owner.readState();

    for (const action of this.owner.actions()) {
      const view = state.find((entry) => entry.action === action);
      const effective = view ? [...view.effective] : [];
      const registered = this.registered.get(action) ?? [];
      const missing = effective.filter((candidate) => !registered.includes(candidate));
      const accepted: string[] = [];

      for (const combo of missing) {
        if (this.shortcuts.register(combo, () => {
          this.onAction(action);
        })) {
          accepted.push(combo);
        }
      }

      const live = [...registered.filter((combo) => effective.includes(combo)), ...accepted];

      if (accepted.length === 0 && missing.length > 0) {
        // The machine refused every new combo: the shortcut the operator was
        // using stays registered, and the state says the new one is taken.
        continue;
      }

      for (const combo of registered) {
        if (!live.includes(combo)) {
          this.shortcuts.unregister(combo);
        }
      }

      this.registered.set(action, live);
    }
  }

  /** The live truth of the registry: what is set, what is registered, what is taken. */
  public getState(): IslandHotkeysState {
    const state = this.owner.readState();

    return {
      actions: this.owner.actions().map((action): IslandHotkeyActionState => {
        const view = state.find((entry) => entry.action === action);
        const defaults = view ? [...view.defaults] : [];
        const effective = view ? [...view.effective] : defaults;

        return {
          action,
          label: view?.label ?? action,
          defaults,
          override: view?.override ?? null,
          effective,
          registered: effective.filter((combo) => this.shortcuts.isRegistered(combo)),
          taken: effective.filter((combo) => !this.shortcuts.isRegistered(combo)),
        };
      }),
    };
  }

  /** The combos the owner says one action runs on. */
  private effectiveCombos(action: IslandHotkeyAction): string[] {
    const view = this.owner.readState().find((entry) => entry.action === action);
    return view ? [...view.effective] : [];
  }
}
