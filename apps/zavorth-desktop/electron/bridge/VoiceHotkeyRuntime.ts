/**
 * Voice hotkey runtime — the desktop's binding to the runtime's shortcuts.
 *
 * The runtime owns the registry of the actions, the validation of an
 * accelerator, the rule of the conflict and the overrides the operator chose.
 * The desktop owns the operating system: it registers the shortcuts with the
 * window manager and it releases them.
 *
 * The runtime is loaded with a literal runtime `require` on purpose: the
 * desktop's Electron project compiles with a `rootDir` that does not contain
 * the repository runtime, so a static import would drag the runtime into the
 * desktop's type check and break its build. The bundler still resolves the
 * literal paths and ships the code inside the application.
 *
 * The **types** of the contract cross the boundary as a type-only import: they
 * are erased at build time, so the desktop learns what an action is without
 * depending on the runtime at runtime.
 */

import { mkdirSync, watch, type FSWatcher } from 'node:fs';
import path from 'node:path';

import type {
  VoiceHotkeyOverrides,
  VoiceIslandHotkeyAction,
} from '../../../../src/contracts/voice/VoiceHotkeyContract.js';

/** One action row, as the desktop reads it. */
export type VoiceHotkeyActionView = {
  readonly action: VoiceIslandHotkeyAction;
  readonly label: string;
  readonly defaults: readonly string[];
  readonly override: string | null;
  readonly effective: readonly string[];
};

/** Why the runtime refuses a change to a shortcut. */
export type VoiceHotkeyRefusal =
  | 'unknown_action'
  | 'invalid_accelerator'
  | 'conflict';

/**
 * The shortcut owner of the runtime, as the desktop uses it.
 *
 * The port is what the bridge needs and nothing more: the actions, their
 * state, the refusal of a change and the write of a change.
 */
export type VoiceHotkeyOwnerPort = {
  /** The actions the island owns, in the order the registry declares them. */
  actions: () => readonly VoiceIslandHotkeyAction[];
  /** The state of every action: defaults, override and effective combos. */
  readState: () => readonly VoiceHotkeyActionView[];
  /** Why a change would be refused, or null when it would be accepted. */
  check: (action: string, combo: string) => VoiceHotkeyRefusal | null;
  /** Persists the operator's choice; false when the runtime refused it. */
  write: (action: string, combo: string) => boolean;
  /** Where the runtime keeps the overrides. */
  getFilePath: () => string;
};

/** The storage of the runtime, as the desktop loads it. */
type VoiceHotkeyStorageShape = {
  load: () => VoiceHotkeyOverrides;
  save: (overrides: VoiceHotkeyOverrides) => void;
  getFilePath: () => string;
};

/** The owner of the runtime, as the desktop loads it. */
type VoiceHotkeyServiceShape = {
  getState: () => { actions: readonly VoiceHotkeyActionView[] };
  check: (action: string, combo: string) => VoiceHotkeyRefusal | null;
  set: (
    action: string,
    combo: string,
  ) => { ok: boolean; action: VoiceIslandHotkeyAction | null; error?: VoiceHotkeyRefusal };
};

/** The modules of the runtime the desktop binds to. */
export type VoiceHotkeyRuntimeModules = {
  VoiceHotkeyService: new (storage: VoiceHotkeyStorageShape) => VoiceHotkeyServiceShape;
  createVoiceHotkeyFileStorage: (projectRoot?: string) => VoiceHotkeyStorageShape;
};

export type VoiceHotkeyRuntimeOptions = {
  /** Where the runtime keeps its voice state. */
  resolveProjectRoot?: () => string | undefined;
  /** The loader of the runtime modules; a test can hand over its own. */
  loadRuntime?: () => VoiceHotkeyRuntimeModules;
};

/**
 * Binds the desktop to the owner of the shortcuts.
 *
 * The runtime is loaded on the first use: a desktop that never asks about a
 * shortcut never pays for it, and a runtime that cannot be reached surfaces
 * when the operator asks instead of at boot.
 */
export function createRuntimeVoiceHotkeyOwner(
  options: VoiceHotkeyRuntimeOptions = {},
): VoiceHotkeyOwnerPort {
  const loadRuntime = options.loadRuntime ?? loadRuntimeHotkeyModules;

  let service: VoiceHotkeyServiceShape | null = null;
  let storage: VoiceHotkeyStorageShape | null = null;

  const owner = (): { service: VoiceHotkeyServiceShape; storage: VoiceHotkeyStorageShape } => {
    if (!service || !storage) {
      const runtime = loadRuntime();
      storage = runtime.createVoiceHotkeyFileStorage(options.resolveProjectRoot?.());
      service = new runtime.VoiceHotkeyService(storage);
    }
    return { service, storage };
  };

  return {
    actions: () => owner().service.getState().actions.map((action) => action.action),
    readState: () => owner().service.getState().actions,
    check: (action, combo) => owner().service.check(action, combo),
    write: (action, combo) => owner().service.set(action, combo).ok,
    getFilePath: () => owner().storage.getFilePath(),
  };
}

/**
 * Watches the file where the runtime keeps the shortcuts.
 *
 * The agent can change a shortcut from the chat, and the desktop is another
 * process: it only learns about it by watching. The runtime writes the file
 * through a temporary name and renames it, so the watch is on the
 * **directory** — a watch on the file itself would follow an inode that no
 * longer exists after the first change.
 *
 * The returned function stops the watch.
 */
export function watchRuntimeVoiceHotkeys(options: {
  owner: VoiceHotkeyOwnerPort;
  onChange: () => void;
}): () => void {
  const filePath = options.owner.getFilePath();
  const directory = path.dirname(filePath);

  try {
    mkdirSync(directory, { recursive: true });
  } catch {
    return () => undefined;
  }

  let watcher: FSWatcher;
  try {
    watcher = watch(directory, (_event, filename) => {
      if (filename && path.basename(filePath) !== filename) {
        return;
      }
      options.onChange();
    });
  } catch {
    return () => undefined;
  }

  watcher.unref?.();

  return () => {
    watcher.close();
  };
}

/** Loads the real shortcut owner from the runtime. */
function loadRuntimeHotkeyModules(): VoiceHotkeyRuntimeModules {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { VoiceHotkeyService } = require(
    '../../../../src/domain/channels/voice/VoiceHotkeyService.js',
  ) as { VoiceHotkeyService: new (storage: VoiceHotkeyStorageShape) => VoiceHotkeyServiceShape };
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { createVoiceHotkeyFileStorage } = require(
    '../../../../src/domain/channels/infrastructure/adapters/voice/VoiceHotkeyFileStorage.js',
  ) as { createVoiceHotkeyFileStorage: (projectRoot?: string) => VoiceHotkeyStorageShape };

  return { VoiceHotkeyService, createVoiceHotkeyFileStorage };
}
