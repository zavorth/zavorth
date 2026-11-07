import { describe, it, expect } from '@jest/globals';

import { VoiceOsPasteBridge } from '../../../../../../../src/domain/channels/infrastructure/adapters/voice/host/VoiceOsPasteBridge.js';

const runner = (): {
  calls: Array<{ command: string; args: readonly string[] }>;
  run: (command: string, args: readonly string[]) => Promise<void>;
} => {
  const calls: Array<{ command: string; args: readonly string[] }> = [];
  return {
    calls,
    run: async (command, args) => {
      calls.push({ command, args });
    },
  };
};

describe('VoiceOsPasteBridge (the keystroke of the operating system)', () => {
  it('delivers the paste on Windows', async () => {
    const { calls, run } = runner();
    const bridge = new VoiceOsPasteBridge({ platform: 'win32', run });

    await bridge.pasteIntoFocusedField();

    expect(calls).toHaveLength(1);
    expect(calls[0]?.command).toBe('powershell');
    expect(calls[0]?.args.join(' ')).toContain('keybd_event');
    expect(calls[0]?.args.join(' ')).toContain('0x56');
  });

  it('delivers the paste on macOS', async () => {
    const { calls, run } = runner();
    const bridge = new VoiceOsPasteBridge({ platform: 'darwin', run });

    await bridge.pasteIntoFocusedField();

    expect(calls[0]?.command).toBe('osascript');
    expect(calls[0]?.args.join(' ')).toContain('keystroke "v"');
  });

  it('delivers the paste on Linux', async () => {
    const { calls, run } = runner();
    const bridge = new VoiceOsPasteBridge({ platform: 'linux', run });

    await bridge.pasteIntoFocusedField();

    expect(calls[0]?.command).toBe('xdotool');
    expect(calls[0]?.args).toEqual(['key', '--clearmodifiers', 'ctrl+v']);
  });

  it('refuses to pretend on a platform it does not know', async () => {
    const bridge = new VoiceOsPasteBridge({ platform: 'aix' as NodeJS.Platform, run: async () => undefined });

    expect(bridge.isSupported()).toBe(false);
    expect(bridge.describe()).toBe('unsupported');
    await expect(bridge.pasteIntoFocusedField()).rejects.toThrow(/no keystroke bridge/i);
  });

  it('says which platform can deliver the keystroke', () => {
    expect(new VoiceOsPasteBridge({ platform: 'win32' }).isSupported()).toBe(true);
    expect(new VoiceOsPasteBridge({ platform: 'darwin' }).isSupported()).toBe(true);
    expect(new VoiceOsPasteBridge({ platform: 'linux' }).isSupported()).toBe(true);
  });

  it('reports the failure of the operating system honestly', async () => {
    const bridge = new VoiceOsPasteBridge({
      platform: 'linux',
      run: async () => {
        throw new Error('xdotool exited with 1');
      },
    });

    await expect(bridge.pasteIntoFocusedField()).rejects.toThrow(/xdotool exited with 1/);
  });
});
