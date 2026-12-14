// @vitest-environment node
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, payload?: unknown) => unknown>(),
  listeners: new Map<string, (event: unknown, payload?: unknown) => void>(),
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (event: unknown, payload?: unknown) => unknown) => {
      native.handlers.set(channel, handler);
    },
    removeHandler: (channel: string) => native.handlers.delete(channel),
    on: (channel: string, listener: (event: unknown, payload?: unknown) => void) => {
      native.listeners.set(channel, listener);
    },
    removeListener: (channel: string) => native.listeners.delete(channel),
  },
}));

import { IPC_CHANNELS } from '../src/core/contracts/IpcContracts.js';
import { createPowerActivityRefcount } from '../electron/power-activity.js';
import {
  createVoiceDictationHost,
  type VoiceDictationOutcome,
  type VoiceDictationPhaseEvent,
  type VoiceDictationSession,
} from '../electron/bridge/VoiceDictationHost.js';
import {
  registerVoiceDictationBridge,
  unavailableVoiceConsent,
  type VoiceDictationBridgeDeps,
} from '../electron/bridge/VoiceDictationBridge.js';

function fakeWindow() {
  const sent: Array<[string, unknown]> = [];
  return {
    sent,
    isDestroyed: () => false,
    webContents: {
      send: (channel: string, payload: unknown) => {
        sent.push([channel, payload]);
      },
    },
  } as never;
}

const outcome = (status: VoiceDictationOutcome['status']): VoiceDictationOutcome => ({
  status,
  transcript: status === 'completed' ? 'hello' : null,
  error: null,
  pendingConsentScopes: [],
});

afterEach(() => {
  native.handlers.clear();
  native.listeners.clear();
});

describe('voice dictation host', () => {
  it('publishes listening then the terminal result; frames without a session drop', async () => {
    const events: VoiceDictationPhaseEvent[] = [];
    let captured: VoiceDictationSession | null = null;
    const host = createVoiceDictationHost({
      onEvent: (event) => events.push(event),
      compose: ({ onPhase }) => {
        onPhase({ phase: 'listening' });
        captured = {
          pushFrame: vi.fn(),
          endCapture: vi.fn(() => onPhase({ phase: 'capture-ended' })),
          run: async () => outcome('completed'),
        };
        return captured;
      },
    });

    host.pushFrame(new Uint8Array([1]));
    expect(host.start()).toBe(true);
    expect(host.start()).toBe(false);
    host.pushFrame(new Uint8Array([2, 3]));
    host.stop();
    await vi.waitFor(() => expect(host.status).toBe('done'));
    expect(events.map((e) => e.phase)).toEqual(['listening', 'capture-ended', 'result']);
    expect((captured as unknown as VoiceDictationSession).pushFrame).toHaveBeenCalledOnce();
    expect(host.listening).toBe(false);
  });

  it('turns a compose throw into a failed terminal result', () => {
    const events: VoiceDictationPhaseEvent[] = [];
    const host = createVoiceDictationHost({
      onEvent: (event) => events.push(event),
      compose: () => {
        throw new Error('runtime missing');
      },
    });
    expect(host.start()).toBe(false);
    expect(events).toEqual([
      expect.objectContaining({ phase: 'result', status: 'failed', error: 'runtime missing' }),
    ]);
  });
});

describe('voice dictation bridge', () => {
  it('fails closed with provider-unavailable and never sends command start', async () => {
    const window = fakeWindow();
    const sent = (window as unknown as { sent: Array<[string, unknown]> }).sent;
    const handle = registerVoiceDictationBridge({ getVoiceWindow: () => window } satisfies VoiceDictationBridgeDeps);
    const start = native.handlers.get(IPC_CHANNELS.VOICE_START);
    expect(start?.({})).toBe(true);
    await vi.waitFor(() =>
      expect(sent.some(([channel, payload]) => channel === IPC_CHANNELS.VOICE_EVENT && (payload as { phase?: string }).phase === 'result')).toBe(true),
    );
    const result = sent.find(([channel]) => channel === IPC_CHANNELS.VOICE_EVENT)?.[1] as { status?: string };
    expect(result.status).toBe('provider-unavailable');
    expect(sent.filter(([, payload]) => payload === 'start')).toHaveLength(0);
    expect(sent.some(([, payload]) => payload === 'stop')).toBe(true);
    handle.cleanup();
    expect(native.handlers.has(IPC_CHANNELS.VOICE_START)).toBe(false);
  });

  it('rejects oversized frames and empty consent scopes', () => {
    const window = fakeWindow();
    const handle = registerVoiceDictationBridge({ getVoiceWindow: () => window });
    const frame = native.listeners.get(IPC_CHANNELS.VOICE_FRAME);
    expect(() => frame?.({}, new Uint8Array(2_000_000))).not.toThrow();
    const grant = native.handlers.get(IPC_CHANNELS.VOICE_CONSENT_GRANT);
    expect(() => grant?.({}, '')).toThrow('capability');
    expect(() => unavailableVoiceConsent.grant('mic')).toThrow('unavailable');
    handle.cleanup();
  });

  it('stops the capture when the machine sleeps', async () => {
    const window = fakeWindow();
    const powerActivity = createPowerActivityRefcount();
    const endCapture = vi.fn();
    const handle = registerVoiceDictationBridge({
      getVoiceWindow: () => window,
      powerActivity,
      compose: ({ onPhase }) => {
        onPhase({ phase: 'listening' });
        return {
          pushFrame: () => undefined,
          endCapture,
          run: () => new Promise<VoiceDictationOutcome>(() => undefined),
        };
      },
    });
    const start = native.handlers.get(IPC_CHANNELS.VOICE_START);
    expect(start?.({})).toBe(true);
    expect(powerActivity.isActive).toBe(true);
    powerActivity.notifySleep();
    expect(endCapture).toHaveBeenCalledOnce();
    handle.cleanup();
    expect(powerActivity.isActive).toBe(false);
  });

  it('keeps an EventEmitter-shaped fake untouched elsewhere', () => {
    expect(new EventEmitter()).toBeInstanceOf(EventEmitter);
  });
});
