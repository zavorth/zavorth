import { beforeEach, describe, expect, it } from 'vitest';

import {
  clearVoiceOutcome,
  failVoiceCapture,
  grantVoiceConsent,
  publishVoicePhase,
  resetVoiceIsland,
  voiceIslandStore,
} from './VoiceIslandStore';

describe('voice island store', () => {
  beforeEach(() => {
    resetVoiceIsland();
  });

  it('starts silent', () => {
    expect(voiceIslandStore.get()).toEqual({
      level: null,
      transcript: null,
      status: 'idle',
      outcome: null,
      failure: null,
      pendingConsent: [],
      grantedConsent: [],
    });
  });

  it('publishes the phase the runtime decided', () => {
    publishVoicePhase({ phase: 'listening' });
    publishVoicePhase({ phase: 'waveform', energy: 0.5 });

    expect(voiceIslandStore.get().status).toBe('listening');
    expect(voiceIslandStore.get().level).toBe(0.5);
  });

  it('names the capabilities the operator still owes', () => {
    publishVoicePhase({
      phase: 'result',
      status: 'consent-denied',
      transcript: null,
      error: null,
      pendingConsentScopes: ['voice-paste-external'],
    });

    expect(voiceIslandStore.get().pendingConsent).toEqual(['voice-paste-external']);
  });

  it('removes a granted capability from what is still missing', () => {
    publishVoicePhase({
      phase: 'result',
      status: 'consent-denied',
      transcript: null,
      error: null,
      pendingConsentScopes: ['voice-paste-external', 'voice-capture-local'],
    });
    grantVoiceConsent('voice-paste-external');

    expect(voiceIslandStore.get().pendingConsent).toEqual(['voice-capture-local']);
    expect(voiceIslandStore.get().grantedConsent).toEqual(['voice-paste-external']);
  });

  it('does not grant the same capability twice', () => {
    grantVoiceConsent('voice-paste-external');
    grantVoiceConsent('voice-paste-external');

    expect(voiceIslandStore.get().grantedConsent).toEqual(['voice-paste-external']);
  });

  it('records that the microphone could not be opened', () => {
    failVoiceCapture();

    expect(voiceIslandStore.get().status).toBe('failed');
    expect(voiceIslandStore.get().failure).toEqual({ kind: 'capture' });
    expect(voiceIslandStore.get().level).toBeNull();
  });

  it('forgets the outcome but keeps what was heard', () => {
    publishVoicePhase({ phase: 'listening' });
    publishVoicePhase({ phase: 'transcript', text: 'ship it' });
    publishVoicePhase({
      phase: 'result',
      status: 'completed',
      transcript: 'ship it',
      error: null,
      pendingConsentScopes: [],
    });

    clearVoiceOutcome();

    expect(voiceIslandStore.get().outcome).toBeNull();
    expect(voiceIslandStore.get().transcript).toBe('ship it');
  });

  it('goes back to silence', () => {
    publishVoicePhase({ phase: 'listening' });
    publishVoicePhase({ phase: 'transcript', text: 'ship it' });

    resetVoiceIsland();

    expect(voiceIslandStore.get().status).toBe('idle');
    expect(voiceIslandStore.get().transcript).toBeNull();
  });
});
