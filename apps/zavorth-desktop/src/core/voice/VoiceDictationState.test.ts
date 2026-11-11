import { describe, expect, it } from 'vitest';

import {
  applyVoiceDictationPhase,
  initialVoiceIslandState,
} from './VoiceDictationState';
import type { VoiceIslandState } from './VoiceDictationState';

const listening = (): VoiceIslandState =>
  applyVoiceDictationPhase(initialVoiceIslandState(), { phase: 'listening' });

describe('applyVoiceDictationPhase', () => {
  it('starts from nothing when the dictation starts', () => {
    const state = applyVoiceDictationPhase(
      { ...initialVoiceIslandState(), transcript: 'old words', level: 0.5 },
      { phase: 'listening' },
    );

    expect(state).toEqual({ ...initialVoiceIslandState(), status: 'listening' });
  });

  it('keeps the level of the voice being heard', () => {
    const state = applyVoiceDictationPhase(listening(), { phase: 'waveform', energy: 0.42 });

    expect(state.level).toBe(0.42);
    expect(state.status).toBe('listening');
  });

  it('forgets the level when the capture ends', () => {
    const state = applyVoiceDictationPhase(
      applyVoiceDictationPhase(listening(), { phase: 'waveform', energy: 0.42 }),
      { phase: 'capture-ended' },
    );

    expect(state.level).toBeNull();
    expect(state.status).toBe('transcribing');
  });

  it('keeps what was heard', () => {
    const state = applyVoiceDictationPhase(listening(), {
      phase: 'transcript',
      text: 'ship the release',
    });

    expect(state.transcript).toBe('ship the release');
  });

  it('tells the outcome of a finished dictation', () => {
    const state = applyVoiceDictationPhase(
      applyVoiceDictationPhase(listening(), { phase: 'transcript', text: 'ship it' }),
      {
        phase: 'result',
        status: 'completed',
        transcript: 'ship it',
        error: null,
        pendingConsentScopes: [],
      },
    );

    expect(state.status).toBe('done');
    expect(state.outcome).toBe('completed');
    expect(state.transcript).toBe('ship it');
    expect(state.failure).toBeNull();
  });

  it('keeps the words it heard when the result carries none', () => {
    const state = applyVoiceDictationPhase(
      applyVoiceDictationPhase(listening(), { phase: 'transcript', text: 'ship it' }),
      {
        phase: 'result',
        status: 'completed',
        transcript: null,
        error: null,
        pendingConsentScopes: [],
      },
    );

    expect(state.transcript).toBe('ship it');
  });

  it('names the capabilities the operator still has to grant', () => {
    const state = applyVoiceDictationPhase(listening(), {
      phase: 'result',
      status: 'consent-denied',
      transcript: null,
      error: null,
      pendingConsentScopes: ['voice-paste-external'],
    });

    expect(state.pendingConsent).toEqual(['voice-paste-external']);
    expect(state.status).toBe('done');
  });

  it('keeps the recipe of a failure the runtime owns', () => {
    const state = applyVoiceDictationPhase(listening(), {
      phase: 'result',
      status: 'failed',
      transcript: null,
      error: 'no model configured - configure this',
      pendingConsentScopes: [],
    });

    expect(state.status).toBe('failed');
    expect(state.failure).toEqual({
      kind: 'runtime',
      message: 'no model configured - configure this',
    });
  });

  it('says a missing model is not a failure of the words', () => {
    const state = applyVoiceDictationPhase(listening(), {
      phase: 'result',
      status: 'provider-unavailable',
      transcript: null,
      error: null,
      pendingConsentScopes: [],
    });

    expect(state.status).toBe('failed');
    expect(state.failure).toEqual({ kind: 'runtime', message: '' });
  });
});
