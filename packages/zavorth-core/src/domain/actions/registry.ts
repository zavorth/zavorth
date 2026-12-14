/**
 * Centralized typed registry for workspace and interface actions.
 *
 * Guarantees zero unhandled combo collisions, validates command identifiers,
 * and maintains decoupling between action metadata and concrete UI handlers.
 */

import { canonicalizeCombo, isMacPlatform } from '../keybinds/combo';
import {
  type ActionCategory,
  type ActionDefinition,
  type ActionHandler,
  type KeybindReadonly,
  type RegisterActionOptions,
  type RegisteredAction,
} from './types';

export class ActionRegistry {
  private readonly actions = new Map<string, RegisteredAction>();
  private readonly comboToAction = new Map<string, string>();
  private readonly listeners = new Set<() => void>();

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  /**
   * Registers a new action definition.
   * Throws if the action id is already present or if any default combo conflicts with an existing action.
   */
  public register(
    definition: ActionDefinition,
    handler?: ActionHandler,
    options?: RegisterActionOptions
  ): RegisteredAction {
    if (!definition.id || typeof definition.id !== 'string' || !definition.id.trim()) {
      throw new Error(`[ActionRegistry] Cannot register action with empty id.`);
    }

    const id = definition.id.trim();

    if (this.actions.has(id) && !options?.overrideExisting) {
      throw new Error(`[ActionRegistry] Action with id '${id}' is already registered.`);
    }

    const canonicalDefaults = definition.defaults.map(canonicalizeCombo);

    // Collision detection across active combinations
    for (const combo of canonicalDefaults) {
      const existingOwner = this.comboToAction.get(combo);
      if (
        existingOwner &&
        existingOwner !== id &&
        !options?.allowConflict &&
        !definition.allowConflict
      ) {
        throw new Error(
          `[ActionRegistry] HotKey combo '${combo}' collides with registered action '${existingOwner}'.`
        );
      }
    }

    // Unbind any previous combos owned by this action if overriding
    if (this.actions.has(id)) {
      this.unregister(id);
    }

    const registered: RegisteredAction = {
      ...definition,
      id,
      activeCombos: canonicalDefaults,
      ...(handler ? { handler } : {}),
    };

    this.actions.set(id, registered);

    for (const combo of canonicalDefaults) {
      this.comboToAction.set(combo, id);
    }

    return registered;
  }

  /**
   * Unregisters an action and frees its assigned hotkey combinations.
   */
  public unregister(id: string): boolean {
    const existing = this.actions.get(id);
    if (!existing) {
      return false;
    }

    for (const combo of existing.activeCombos) {
      if (this.comboToAction.get(combo) === id) {
        this.comboToAction.delete(combo);
      }
    }

    return this.actions.delete(id);
  }

  /**
   * Binds or updates the execution handler for an existing registered action.
   */
  public bindHandler(id: string, handler: ActionHandler): void {
    const existing = this.actions.get(id);
    if (!existing) {
      throw new Error(`[ActionRegistry] Cannot bind handler to unknown action '${id}'.`);
    }

    this.actions.set(id, {
      ...existing,
      handler,
    });
  }

  /**
   * Resolves an action by its unique identifier.
   */
  public resolve(id: string): RegisteredAction | undefined {
    return this.actions.get(id);
  }

  /**
   * Resolves an action matching the given normalized hotkey combo.
   */
  public findByCombo(combo: string): RegisteredAction | undefined {
    const canonical = canonicalizeCombo(combo);
    const id = this.comboToAction.get(canonical);
    return id ? this.actions.get(id) : undefined;
  }

  /**
   * Lists all registered actions, optionally filtered by category.
   */
  public list(category?: ActionCategory): readonly RegisteredAction[] {
    const all = Array.from(this.actions.values());
    if (!category) {
      return all;
    }
    return all.filter((action) => action.category === category);
  }

  /**
   * Executes the registered handler for an action.
   */
  public async execute(id: string, context?: unknown): Promise<void> {
    const action = this.actions.get(id);
    if (!action) {
      throw new Error(`[ActionRegistry] Execution failed: action '${id}' not found.`);
    }

    if (!action.handler) {
      throw new Error(`[ActionRegistry] Action '${id}' has no executable handler bound.`);
    }

    await action.handler(context);
  }

  /**
   * Registers a contributed action (built-in ids cannot be shadowed).
   */
  public registerContributed(
    definition: Omit<ActionDefinition, 'contributed'>,
    handler: ActionHandler
  ): RegisteredAction {
    const existing = this.actions.get(definition.id);
    if (existing && !existing.contributed) {
      throw new Error(`[ActionRegistry] Contributed action cannot shadow built-in '${definition.id}'.`);
    }
    return this.register(
      { ...definition, contributed: true },
      handler,
      { overrideExisting: true, allowConflict: definition.allowConflict }
    );
  }

  public listContributed(): readonly RegisteredAction[] {
    return Array.from(this.actions.values()).filter((a) => a.contributed === true);
  }

  /**
   * Rebinds an action to new hotkey combos, updating combo lookup indices.
   * Returns conflicting action IDs if any non-conflict-exempt action owns the combo.
   */
  public rebind(id: string, combos: readonly string[]): readonly string[] {
    const existing = this.actions.get(id);
    if (!existing) {
      throw new Error(`[ActionRegistry] Cannot rebind unknown action '${id}'.`);
    }

    const canonical = combos.map(canonicalizeCombo).filter(Boolean);
    const conflicts = this.findConflicts(id, canonical);

    for (const oldCombo of existing.activeCombos) {
      if (this.comboToAction.get(oldCombo) === id) {
        this.comboToAction.delete(oldCombo);
      }
    }

    const updated: RegisteredAction = {
      ...existing,
      activeCombos: canonical,
    };
    this.actions.set(id, updated);

    for (const combo of canonical) {
      this.comboToAction.set(combo, id);
    }

    this.notify();
    return conflicts;
  }

  public resetBinding(id: string): void {
    const existing = this.actions.get(id);
    if (!existing) return;
    this.rebind(id, existing.defaults);
  }

  public findConflicts(targetId: string, combos: readonly string[]): readonly string[] {
    const conflicts: string[] = [];
    for (const raw of combos) {
      const canonical = canonicalizeCombo(raw);
      for (const action of this.actions.values()) {
        if (action.id !== targetId && action.activeCombos.includes(canonical)) {
          conflicts.push(action.id);
        }
      }
    }
    return conflicts;
  }

  public exportOverrides(): Record<string, readonly string[]> {
    const overrides: Record<string, readonly string[]> = {};
    for (const action of this.actions.values()) {
      const canonicalDefaults = action.defaults.map(canonicalizeCombo);
      const changed =
        action.activeCombos.length !== canonicalDefaults.length ||
        action.activeCombos.some((c, i) => c !== canonicalDefaults[i]);
      if (changed) {
        overrides[action.id] = [...action.activeCombos];
      }
    }
    return overrides;
  }

  public applyOverrides(overrides: Readonly<Record<string, readonly string[]>>): void {
    for (const [id, combos] of Object.entries(overrides)) {
      if (this.actions.has(id) && Array.isArray(combos)) {
        this.rebind(id, combos);
      }
    }
  }

  /**
   * Clears all registered actions (primarily for test isolation).
   */
  public clear(): void {
    this.actions.clear();
    this.comboToAction.clear();
    this.notify();
  }
}

/**
 * Global singleton action registry.
 */
export const defaultActionRegistry = new ActionRegistry();

/**
 * Helper to construct strongly typed built-in action definitions cleanly.
 */
function defineAction(
  id: string,
  category: ActionCategory,
  defaults: readonly string[] = [],
  flags?: { global?: boolean; allowConflict?: boolean }
): ActionDefinition {
  return {
    id,
    category,
    defaults,
    ...(flags?.global ? { global: true } : {}),
    ...(flags?.allowConflict ? { allowConflict: true } : {}),
  };
}

export const PROFILE_SLOT_COUNT = 18;
export const SESSION_SLOT_COUNT = 9;

function buildProfileSlotCombo(slot: number): string {
  return slot <= 9 ? `mod+${slot}` : `mod+alt+${slot - 9}`;
}

const PROFILE_SWITCH_ACTIONS: readonly ActionDefinition[] = Array.from(
  { length: PROFILE_SLOT_COUNT },
  (_, index) =>
    defineAction(`profile.switch.${index + 1}`, 'profiles', [buildProfileSlotCombo(index + 1)])
);

const SESSION_SLOT_ACTIONS: readonly ActionDefinition[] = Array.from(
  { length: SESSION_SLOT_COUNT },
  (_, index) =>
    defineAction(`session.slot.${index + 1}`, 'session', [`ctrl+${index + 1}`], {
      allowConflict: true,
    })
);

/**
 * Standard catalogue of built-in interface actions (§2.4).
 */
export const BUILTIN_ACTION_DEFINITIONS: readonly ActionDefinition[] = [
  // ── Composer ──
  defineAction('composer.focus', 'composer', ['/', 'enter', 'mod+l']),
  defineAction('composer.modelPicker', 'composer', ['mod+shift+m']),
  defineAction('composer.voice', 'composer', isMacPlatform() ? ['ctrl+b'] : []),

  // ── Profiles ──
  defineAction('profile.default', 'profiles', ['mod+d']),
  ...PROFILE_SWITCH_ACTIONS,
  defineAction('profile.next', 'profiles', ['mod+shift+]']),
  defineAction('profile.prev', 'profiles', ['mod+shift+[']),
  defineAction('profile.toggleAll', 'profiles', ['mod+shift+0']),
  defineAction('profile.create', 'profiles', []),

  // ── Session ──
  defineAction('session.new', 'session', ['mod+n']),
  defineAction('session.newTab', 'session', ['mod+t']),
  defineAction('session.newWindow', 'session', ['mod+shift+n']),
  defineAction('session.next', 'session', ['ctrl+tab', 'ctrl+pagedown']),
  defineAction('session.prev', 'session', ['ctrl+shift+tab', 'ctrl+pageup']),
  ...SESSION_SLOT_ACTIONS,
  defineAction('session.focusSearch', 'session', ['mod+shift+f']),
  defineAction('session.togglePin', 'session', []),
  defineAction('session.archive', 'session', []),
  defineAction('workspace.newWorktree', 'session', ['mod+shift+b']),
  defineAction('workspace.openFolder', 'session', ['mod+o']),

  // ── Navigation ──
  defineAction('nav.commandPalette', 'navigation', ['mod+k', 'mod+p'], { global: true }),
  defineAction('nav.commandCenter', 'navigation', ['mod+.']),
  defineAction('nav.settings', 'navigation', ['mod+,']),
  defineAction('nav.profiles', 'navigation', []),
  defineAction('nav.skills', 'navigation', []),
  defineAction('nav.workbench', 'navigation', ['mod+shift+w']),
  defineAction('nav.messaging', 'navigation', []),
  defineAction('nav.artifacts', 'navigation', []),
  defineAction('nav.cron', 'navigation', []),
  defineAction('nav.agents', 'navigation', []),

  // ── View ──
  defineAction('view.toggleSidebar', 'view', ['mod+b']),
  defineAction('view.toggleRightSidebar', 'view', ['mod+j']),
  defineAction('view.toggleStatusbar', 'view', ['mod+shift+s']),
  defineAction('view.toggleTabStrip', 'view', ['mod+alt+t']),
  defineAction('view.toggleProfileRail', 'view', []),
  defineAction('view.toggleReview', 'view', ['mod+g']),
  defineAction('view.showFiles', 'view', []),
  defineAction('view.showBrowser', 'view', ['mod+shift+l']),
  defineAction('view.toggleHud', 'view', ['mod+shift+h']),
  defineAction('view.showTerminal', 'view', ['ctrl+`']),
  defineAction('view.newTerminal', 'view', ['ctrl+shift+`']),
  defineAction('view.nextTerminal', 'view', ['ctrl+shift+down']),
  defineAction('view.prevTerminal', 'view', ['ctrl+shift+up']),
  defineAction('view.closeTerminal', 'view', ['ctrl+shift+w'], { allowConflict: true }),
  defineAction('view.flipPanes', 'view', ['mod+\\']),
  defineAction('view.closeTab', 'view', ['mod+w']),
  defineAction('view.reopenTab', 'view', ['mod+shift+t']),
  defineAction('view.findInPage', 'view', ['mod+f']),
  defineAction('view.findNext', 'view', []),
  defineAction('view.findPrevious', 'view', []),
  defineAction('appearance.toggleMode', 'view', ['shift+x']),
  defineAction('keybinds.openPanel', 'view', ['mod+/']),
];

function defineReadonlyKeybind(
  id: string,
  category: ActionCategory,
  keys: readonly string[]
): KeybindReadonly {
  return { id, category, keys };
}

/**
 * Fixed, non-rebindable shortcuts surfaced read-only in the shortcuts panel.
 * Excluded from BUILTIN_ACTION_DEFINITIONS so they never appear as rebindable.
 */
export const KEYBIND_READONLY: readonly KeybindReadonly[] = [
  defineReadonlyKeybind('composer.send', 'composer', ['enter']),
  defineReadonlyKeybind('composer.newline', 'composer', ['shift+enter']),
  defineReadonlyKeybind('composer.steer', 'composer', ['enter']),
  defineReadonlyKeybind('composer.queue', 'composer', ['mod+enter']),
  defineReadonlyKeybind('composer.sendQueued', 'composer', ['mod+shift+k']),
  defineReadonlyKeybind('composer.mention', 'composer', ['@']),
  defineReadonlyKeybind('composer.slash', 'composer', ['/']),
  defineReadonlyKeybind('composer.help', 'composer', ['?']),
  defineReadonlyKeybind('composer.history', 'composer', ['up', 'down']),
  defineReadonlyKeybind('composer.cancel', 'composer', ['escape']),
  // `composer.focus` binds mod+l executably (BUILTIN_ACTION_DEFINITIONS).
  defineReadonlyKeybind('view.selectionToComposer', 'view', ['mod+l']),
  defineReadonlyKeybind(
    'view.terminalCopy',
    'view',
    isMacPlatform() ? ['mod+c'] : ['mod+shift+c']
  ),
  defineReadonlyKeybind(
    'view.terminalPaste',
    'view',
    isMacPlatform() ? ['mod+v'] : ['mod+shift+v']
  ),
  defineReadonlyKeybind('hud.snapToPointer', 'view', ['mod+shift+g']),
];

/**
 * Initializes the default registry with built-in commands.
 */
export function initializeDefaultActions(registry: ActionRegistry = defaultActionRegistry): void {
  for (const def of BUILTIN_ACTION_DEFINITIONS) {
    if (!registry.resolve(def.id)) {
      registry.register(def, undefined, def.allowConflict ? { allowConflict: true } : undefined);
    }
  }
}
