import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  createRuntimeVoiceHotkeyOwner,
  watchRuntimeVoiceHotkeys,
  type VoiceHotkeyRuntimeModules,
} from './VoiceHotkeyRuntime.js';
import {
  VoiceHotkeyService,
  type VoiceHotkeyStorage,
} from '../../../../src/domain/channels/voice/VoiceHotkeyService.js';
import type { VoiceHotkeyOverrides } from '../../../../src/contracts/voice/VoiceHotkeyContract.js';

/** The runtime modules, over an in-memory storage. */
function fakeRuntime(filePath: string): {
  modules: VoiceHotkeyRuntimeModules;
  storage: VoiceHotkeyStorage & { getFilePath: () => string };
} {
  const overrides: VoiceHotkeyOverrides = {};
  const storage = {
    load: (): VoiceHotkeyOverrides => ({ ...overrides }),
    save: (next: VoiceHotkeyOverrides): void => {
      for (const key of Object.keys(overrides) as (keyof VoiceHotkeyOverrides)[]) {
        delete overrides[key];
      }
      Object.assign(overrides, next);
    },
    getFilePath: (): string => filePath,
  };

  return {
    modules: {
      VoiceHotkeyService,
      createVoiceHotkeyFileStorage: () => storage,
    },
    storage,
  };
}

describe('createRuntimeVoiceHotkeyOwner', () => {
  it('answers the actions the runtime owns', () => {
    const owner = createRuntimeVoiceHotkeyOwner({
      loadRuntime: () => fakeRuntime('/tmp/hotkeys.json').modules,
    });

    expect(owner.actions()).toEqual(['island.dictate']);
  });

  it('answers the defaults of an action nobody changed', () => {
    const owner = createRuntimeVoiceHotkeyOwner({
      loadRuntime: () => fakeRuntime('/tmp/hotkeys.json').modules,
    });

    const state = owner.readState();

    expect(state[0]?.defaults).toContain('CommandOrControl+Shift+D');
    expect(state[0]?.override).toBeNull();
  });

  it('refuses a malformed accelerator without writing anything', () => {
    const runtime = fakeRuntime('/tmp/hotkeys.json');
    const owner = createRuntimeVoiceHotkeyOwner({ loadRuntime: () => runtime.modules });

    expect(owner.check('island.dictate', 'Control+Shift')).toBe('invalid_accelerator');
    expect(runtime.storage.load()).toEqual({});
  });

  it('writes the choice the operator made', () => {
    const runtime = fakeRuntime('/tmp/hotkeys.json');
    const owner = createRuntimeVoiceHotkeyOwner({ loadRuntime: () => runtime.modules });

    expect(owner.write('island.dictate', 'CommandOrControl+Alt+D')).toBe(true);
    expect(runtime.storage.load()).toEqual({ 'island.dictate': 'CommandOrControl+Alt+D' });
  });

  it('answers where the runtime keeps the shortcuts', () => {
    const owner = createRuntimeVoiceHotkeyOwner({
      loadRuntime: () => fakeRuntime('/tmp/hotkeys.json').modules,
    });

    expect(owner.getFilePath()).toBe('/tmp/hotkeys.json');
  });

  it('loads the runtime only when it is first used', () => {
    let loads = 0;
    const runtime = fakeRuntime('/tmp/hotkeys.json');
    const owner = createRuntimeVoiceHotkeyOwner({
      loadRuntime: () => {
        loads += 1;
        return runtime.modules;
      },
    });

    expect(loads).toBe(0);
    owner.actions();
    expect(loads).toBe(1);
  });
});

describe('watchRuntimeVoiceHotkeys', () => {
  it('calls back when the runtime rewrites the shortcuts', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-hotkey-watch-'));
    const filePath = path.join(directory, 'hotkeys.json');
    const runtime = fakeRuntime(filePath);
    const owner = createRuntimeVoiceHotkeyOwner({ loadRuntime: () => runtime.modules });

    let changes = 0;
    const stop = watchRuntimeVoiceHotkeys({
      owner,
      onChange: () => {
        changes += 1;
      },
    });

    try {
      fs.writeFileSync(filePath, '{}\n', 'utf8');
      await waitFor(() => changes > 0);
      expect(changes).toBeGreaterThan(0);
    } finally {
      stop();
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it('stops watching when the returned function is called', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-hotkey-watch-'));
    const filePath = path.join(directory, 'hotkeys.json');
    const runtime = fakeRuntime(filePath);
    const owner = createRuntimeVoiceHotkeyOwner({ loadRuntime: () => runtime.modules });

    let changes = 0;
    const stop = watchRuntimeVoiceHotkeys({
      owner,
      onChange: () => {
        changes += 1;
      },
    });
    stop();

    fs.writeFileSync(filePath, '{}\n', 'utf8');
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(changes).toBe(0);
    fs.rmSync(directory, { recursive: true, force: true });
  });
});

/** Waits until the condition holds, or fails the test. */
async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) {
      throw new Error('Timed out waiting for the watcher.');
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
