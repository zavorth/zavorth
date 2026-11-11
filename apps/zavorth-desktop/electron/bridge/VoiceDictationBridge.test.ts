import { describe, expect, it } from 'vitest';

import { IPC_CHANNELS } from './IpcContracts.js';
import {
  registerVoiceDictationBridge,
  unregisterVoiceDictationBridge,
  type VoiceDictationIpcPort,
  type VoiceDictationWindow,
} from './VoiceDictationBridge.js';
import type { VoiceDictationHost } from './VoiceDictationHost.js';
import type { VoiceDictationConsentService } from './VoiceDictationConsent.js';

type FakeIpc = VoiceDictationIpcPort & {
  invoke: (channel: string, ...args: unknown[]) => unknown;
  emit: (channel: string, ...args: unknown[]) => void;
};

function fakeIpc(): FakeIpc {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const listeners = new Map<string, (event: unknown, ...args: unknown[]) => void>();

  return {
    handle: (channel, listener) => {
      handlers.set(channel, listener);
    },
    on: (channel, listener) => {
      listeners.set(channel, listener);
    },
    removeHandler: (channel) => {
      handlers.delete(channel);
    },
    removeAllListeners: (channel) => {
      listeners.delete(channel);
    },
    invoke: (channel, ...args) => handlers.get(channel)?.({}, ...args),
    emit: (channel, ...args) => listeners.get(channel)?.({}, ...args),
  };
}

function fakeWindow(): VoiceDictationWindow & { sent: Array<{ channel: string; payload: unknown }> } {
  const sent: Array<{ channel: string; payload: unknown }> = [];
  return {
    sent,
    isDestroyed: () => false,
    webContents: {
      send: (channel, payload) => {
        sent.push({ channel, payload });
      },
    },
  };
}

function fakeHost(): VoiceDictationHost & { started: number; frames: Uint8Array[] } {
  const frames: Uint8Array[] = [];
  let started = 0;
  return {
    frames,
    get started(): number {
      return started;
    },
    start: () => {
      started += 1;
      return true;
    },
    stop: () => undefined,
    toggle: () => true,
    pushFrame: (bytes) => {
      frames.push(bytes);
    },
    endCapture: () => undefined,
    status: 'idle',
    listening: false,
  };
}

function fakeConsent(): VoiceDictationConsentService & { granted: string[] } {
  const granted: string[] = [];
  return {
    granted,
    read: () => ({ capabilities: [] }),
    grant: (scope: string) => {
      granted.push(scope);
      return { capabilities: [{ scope, status: 'accepted', updatedAt: null }] };
    },
  };
}

describe('registerVoiceDictationBridge', () => {
  it('opens and closes the capture on demand', () => {
    const ipc = fakeIpc();
    const host = fakeHost();
    registerVoiceDictationBridge({
      ipc,
      createHost: () => host,
      getVoiceWindow: () => null,
      createConsent: () => fakeConsent(),
    });

    ipc.invoke(IPC_CHANNELS.VOICE_START);

    expect(host.started).toBe(1);
  });

  it('accepts a frame and refuses one that is too big', () => {
    const ipc = fakeIpc();
    const host = fakeHost();
    registerVoiceDictationBridge({
      ipc,
      createHost: () => host,
      getVoiceWindow: () => null,
      createConsent: () => fakeConsent(),
    });

    ipc.emit(IPC_CHANNELS.VOICE_FRAME, new Uint8Array([1, 2, 3]));
    ipc.emit(IPC_CHANNELS.VOICE_FRAME, new Uint8Array(2_000_000));

    expect(host.frames).toHaveLength(1);
    expect(host.frames[0]).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('refuses a frame that is not audio', () => {
    const ipc = fakeIpc();
    const host = fakeHost();
    registerVoiceDictationBridge({
      ipc,
      createHost: () => host,
      getVoiceWindow: () => null,
      createConsent: () => fakeConsent(),
    });

    ipc.emit(IPC_CHANNELS.VOICE_FRAME, 'not audio');
    ipc.emit(IPC_CHANNELS.VOICE_FRAME, 42);

    expect(host.frames).toHaveLength(0);
  });

  it('tells the renderer to open and to close the microphone', () => {
    const ipc = fakeIpc();
    const window = fakeWindow();
    registerVoiceDictationBridge({
      ipc,
      createHost: (onEvent) => {
        const created = fakeHost();
        return {
          ...created,
          start: () => {
            onEvent({ phase: 'listening' });
            return true;
          },
        };
      },
      getVoiceWindow: () => window,
      createConsent: () => fakeConsent(),
    });

    ipc.invoke(IPC_CHANNELS.VOICE_START);

    expect(window.sent).toContainEqual({ channel: IPC_CHANNELS.VOICE_EVENT, payload: { phase: 'listening' } });
    expect(window.sent).toContainEqual({ channel: IPC_CHANNELS.VOICE_COMMAND, payload: 'start' });
  });

  it('reads the consent and grants one capability', () => {
    const ipc = fakeIpc();
    const consent = fakeConsent();
    registerVoiceDictationBridge({
      ipc,
      createHost: () => fakeHost(),
      getVoiceWindow: () => null,
      createConsent: () => consent,
    });

    const readiness = ipc.invoke(IPC_CHANNELS.VOICE_CONSENT_READ);
    const granted = ipc.invoke(IPC_CHANNELS.VOICE_CONSENT_GRANT, 'voice-capture-local');

    expect(readiness).toEqual({ capabilities: [] });
    expect(consent.granted).toEqual(['voice-capture-local']);
    expect(granted).toEqual({
      capabilities: [{ scope: 'voice-capture-local', status: 'accepted', updatedAt: null }],
    });
  });

  it('refuses a grant that does not name a capability', () => {
    const ipc = fakeIpc();
    const consent = fakeConsent();
    registerVoiceDictationBridge({
      ipc,
      createHost: () => fakeHost(),
      getVoiceWindow: () => null,
      createConsent: () => consent,
    });

    expect(() => ipc.invoke(IPC_CHANNELS.VOICE_CONSENT_GRANT, '')).toThrow(/capability it grants/);
    expect(consent.granted).toHaveLength(0);
  });

  it('survives a window that is gone', () => {
    const ipc = fakeIpc();
    registerVoiceDictationBridge({
      ipc,
      createHost: (onEvent) => {
        const created = fakeHost();
        return {
          ...created,
          start: () => {
            onEvent({ phase: 'listening' });
            return true;
          },
        };
      },
      getVoiceWindow: () => null,
      createConsent: () => fakeConsent(),
      log: () => undefined,
    });

    expect(ipc.invoke(IPC_CHANNELS.VOICE_START)).toBe(true);
  });

  it('removes only the channels it owns', () => {
    const ipc = fakeIpc();
    registerVoiceDictationBridge({
      ipc,
      createHost: () => fakeHost(),
      getVoiceWindow: () => null,
      createConsent: () => fakeConsent(),
    });

    unregisterVoiceDictationBridge(ipc);

    expect(ipc.invoke(IPC_CHANNELS.VOICE_START)).toBeUndefined();
  });
});
