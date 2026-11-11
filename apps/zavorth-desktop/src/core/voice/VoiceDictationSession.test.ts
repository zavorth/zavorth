import { beforeEach, describe, expect, it } from 'vitest';

import type {
  DesktopVoiceApi,
  VoiceConsentReadiness,
  VoiceDictationCommand,
  VoiceDictationPhaseEvent,
} from '../bridge/DesktopBridge';
import type { VoiceCapture } from './VoiceCapture';
import { createVoiceDictationSession } from './VoiceDictationSession';
import { resetVoiceIsland, voiceIslandStore } from './VoiceIslandStore';

/** Lets the promises of the session settle. */
const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0));
};

const createFakeVoice = () => {
  const frames: Uint8Array[] = [];
  const ended: number[] = [];
  const grants: string[] = [];
  let commandHandler: ((command: VoiceDictationCommand) => void) | null = null;
  let eventHandler: ((event: VoiceDictationPhaseEvent) => void) | null = null;

  const voice: DesktopVoiceApi = {
    toggle: async () => true,
    stop: async () => true,
    pushFrame: (bytes) => {
      frames.push(bytes);
    },
    endCapture: () => {
      ended.push(frames.length);
    },
    onEvent: (callback) => {
      eventHandler = callback;
      return () => {
        eventHandler = null;
      };
    },
    onCommand: (callback) => {
      commandHandler = callback;
      return () => {
        commandHandler = null;
      };
    },
    grantConsent: async (scope): Promise<VoiceConsentReadiness> => {
      grants.push(scope);
      return {
        capabilities: [{ scope, status: 'accepted', updatedAt: null }],
      };
    },
  };

  return {
    voice,
    frames,
    ended,
    grants,
    command: (command: VoiceDictationCommand) => {
      commandHandler?.(command);
    },
    event: (event: VoiceDictationPhaseEvent) => {
      eventHandler?.(event);
    },
    isListening: () => commandHandler !== null,
  };
};

const createFakeCapture = () => {
  const state = { started: 0, stopped: 0, active: false };
  let sink: ((bytes: Uint8Array) => void) | null = null;

  const capture: VoiceCapture = {
    start: async () => {
      state.started += 1;
      state.active = true;
    },
    stop: () => {
      state.stopped += 1;
      state.active = false;
    },
    get active(): boolean {
      return state.active;
    },
  };

  return {
    capture,
    state,
    emit: (bytes: Uint8Array) => {
      sink?.(bytes);
    },
    create: (onFrame: (bytes: Uint8Array) => void): VoiceCapture => {
      sink = onFrame;
      return capture;
    },
  };
};

describe('voice dictation session', () => {
  beforeEach(() => {
    resetVoiceIsland();
  });

  it('listens to the phases and to the commands', () => {
    const fake = createFakeVoice();
    const capture = createFakeCapture();
    const session = createVoiceDictationSession({
      voice: fake.voice,
      createCapture: capture.create,
    });

    expect(fake.isListening()).toBe(false);
    session.start();
    expect(fake.isListening()).toBe(true);
    session.stop();
    expect(fake.isListening()).toBe(false);
  });

  it('opens the microphone when the main process asks for it', async () => {
    const fake = createFakeVoice();
    const capture = createFakeCapture();
    const session = createVoiceDictationSession({
      voice: fake.voice,
      createCapture: capture.create,
    });
    session.start();

    fake.command('start');
    await flush();

    expect(capture.state.started).toBe(1);
    expect(capture.state.active).toBe(true);
  });

  it('delivers the frames it tapped', async () => {
    const fake = createFakeVoice();
    const capture = createFakeCapture();
    const session = createVoiceDictationSession({
      voice: fake.voice,
      createCapture: capture.create,
    });
    session.start();
    fake.command('start');
    await flush();

    capture.emit(new Uint8Array([1, 2, 3]));

    expect(fake.frames).toHaveLength(1);
    expect(Array.from(fake.frames[0])).toEqual([1, 2, 3]);
  });

  it('drops a frame of a capture that already ended', async () => {
    const fake = createFakeVoice();
    const capture = createFakeCapture();
    const session = createVoiceDictationSession({
      voice: fake.voice,
      createCapture: capture.create,
    });
    session.start();
    fake.command('start');
    await flush();

    fake.command('stop');
    capture.emit(new Uint8Array([1]));

    expect(fake.frames).toHaveLength(0);
    expect(capture.state.stopped).toBeGreaterThan(0);
  });

  it('publishes the phases the runtime decided', () => {
    const fake = createFakeVoice();
    const capture = createFakeCapture();
    const session = createVoiceDictationSession({
      voice: fake.voice,
      createCapture: capture.create,
    });
    session.start();

    fake.event({ phase: 'listening' });
    fake.event({ phase: 'waveform', energy: 0.3 });

    expect(voiceIslandStore.get().status).toBe('listening');
    expect(voiceIslandStore.get().level).toBe(0.3);
  });

  it('closes a microphone that opened after the dictation ended', async () => {
    const fake = createFakeVoice();
    const capture = createFakeCapture();
    const session = createVoiceDictationSession({
      voice: fake.voice,
      createCapture: capture.create,
    });
    session.start();

    fake.command('start');
    fake.command('stop');
    await flush();

    expect(capture.state.stopped).toBeGreaterThan(0);
  });

  it('says the microphone could not be opened', async () => {
    const fake = createFakeVoice();
    const session = createVoiceDictationSession({
      voice: fake.voice,
      createCapture: () => ({
        start: async () => {
          throw new Error('Permission denied');
        },
        stop: () => undefined,
        get active(): boolean {
          return false;
        },
      }),
      log: () => undefined,
    });
    session.start();

    fake.command('start');
    await flush();

    expect(voiceIslandStore.get().failure).toEqual({ kind: 'capture' });
    expect(fake.ended).toHaveLength(1);
  });

  it('records the permission the operator granted', async () => {
    const fake = createFakeVoice();
    const capture = createFakeCapture();
    const session = createVoiceDictationSession({
      voice: fake.voice,
      createCapture: capture.create,
    });
    session.start();

    const granted = await session.grantConsent('voice-paste-external');

    expect(granted).toBe(true);
    expect(fake.grants).toEqual(['voice-paste-external']);
    expect(voiceIslandStore.get().grantedConsent).toEqual(['voice-paste-external']);
  });

  it('tells the runtime that no more frames will arrive', async () => {
    const fake = createFakeVoice();
    const capture = createFakeCapture();
    const session = createVoiceDictationSession({
      voice: fake.voice,
      createCapture: capture.create,
    });
    session.start();
    fake.command('start');
    await flush();

    session.stop();

    expect(capture.state.stopped).toBeGreaterThan(0);
    expect(fake.ended).toHaveLength(1);
  });
});
