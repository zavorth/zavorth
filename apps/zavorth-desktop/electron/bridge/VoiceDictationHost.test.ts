import { describe, expect, it } from 'vitest';

import {
  createVoiceDictationHost,
  type VoiceDictationComposer,
  type VoiceDictationOutcome,
  type VoiceDictationSession,
} from './VoiceDictationHost.js';
import type { VoiceDictationPhaseEvent } from './IpcContracts.js';

type FakeSession = {
  session: VoiceDictationSession;
  pushed: Uint8Array[];
  ended: number;
};

function fakeSession(outcome?: Partial<VoiceDictationOutcome>): FakeSession {
  const pushed: Uint8Array[] = [];
  let ended = 0;

  return {
    pushed,
    get ended(): number {
      return ended;
    },
    session: {
      pushFrame: (bytes: Uint8Array) => {
        pushed.push(bytes);
      },
      endCapture: () => {
        ended += 1;
      },
      run: async () => ({
        status: 'completed',
        transcript: 'hello',
        error: null,
        pendingConsentScopes: [],
        ...outcome,
      }),
    },
  };
}

describe('createVoiceDictationHost', () => {
  it('opens one session at a time', () => {
    const sessions: VoiceDictationSession[] = [];
    const compose: VoiceDictationComposer = () => {
      const fake = fakeSession();
      sessions.push(fake.session);
      return fake.session;
    };

    const host = createVoiceDictationHost({ compose });

    expect(host.start()).toBe(true);
    expect(host.start()).toBe(false);
    expect(sessions).toHaveLength(1);
  });

  it('publishes the phases of the session', async () => {
    const events: VoiceDictationPhaseEvent[] = [];
    const compose: VoiceDictationComposer = ({ onPhase }) => {
      const fake = fakeSession();
      queueMicrotask(() => {
        onPhase({ phase: 'listening' });
        onPhase({ phase: 'waveform', energy: 0.4 });
        onPhase({ phase: 'capture-ended' });
        onPhase({ phase: 'transcript', text: 'hello' });
      });
      return fake.session;
    };

    const host = createVoiceDictationHost({ compose, onEvent: (event) => events.push(event) });
    host.start();

    await new Promise((resolve) => setImmediate(resolve));

    expect(events.map((event) => event.phase)).toEqual([
      'listening',
      'waveform',
      'capture-ended',
      'transcript',
      'result',
    ]);
    const result = events.at(-1);
    expect(result).toMatchObject({ phase: 'result', status: 'completed', transcript: 'hello' });
  });

  it('reports the capabilities the runtime found missing', async () => {
    const events: VoiceDictationPhaseEvent[] = [];
    const compose: VoiceDictationComposer = () =>
      fakeSession({ status: 'consent-denied', transcript: null, error: 'not allowed', pendingConsentScopes: ['voice-paste-external'] })
        .session;

    const host = createVoiceDictationHost({ compose, onEvent: (event) => events.push(event) });
    host.start();

    await new Promise((resolve) => setImmediate(resolve));

    expect(events.at(-1)).toMatchObject({
      phase: 'result',
      status: 'consent-denied',
      pendingConsentScopes: ['voice-paste-external'],
    });
  });

  it('ends the capture of the open session and does not open another', () => {
    const fake = fakeSession();
    const compose: VoiceDictationComposer = () => fake.session;

    const host = createVoiceDictationHost({ compose });
    host.start();

    expect(host.toggle()).toBe(false);
    expect(fake.ended).toBe(1);
  });

  it('drops a frame that arrives after the session closed', () => {
    const fake = fakeSession();
    const compose: VoiceDictationComposer = () => fake.session;

    const host = createVoiceDictationHost({ compose });
    host.pushFrame(new Uint8Array([1, 2, 3]));

    expect(fake.pushed).toHaveLength(0);
  });

  it('keeps the dictation alive when the surface refuses to draw', async () => {
    const compose: VoiceDictationComposer = () => fakeSession().session;
    const host = createVoiceDictationHost({
      compose,
      onEvent: () => {
        throw new Error('the surface is gone');
      },
      log: () => undefined,
    });

    expect(host.start()).toBe(true);
    await new Promise((resolve) => setImmediate(resolve));
    expect(host.status).toBe('done');
  });

  it('fails honestly when the runtime cannot be reached', () => {
    const events: VoiceDictationPhaseEvent[] = [];
    const host = createVoiceDictationHost({
      compose: () => {
        throw new Error('the runtime is not there');
      },
      onEvent: (event) => events.push(event),
    });

    expect(host.start()).toBe(false);
    expect(host.status).toBe('failed');
    expect(events.at(-1)).toMatchObject({ phase: 'result', status: 'failed' });
  });
});
