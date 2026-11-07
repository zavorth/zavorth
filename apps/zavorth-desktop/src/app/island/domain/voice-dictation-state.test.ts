import { describe, expect, it } from 'vitest';

import {
  applyVoiceDictationPhase,
  initialVoiceDictationViewState,
} from './voice-dictation-state';

describe('applyVoiceDictationPhase', () => {
  it('starts from nothing when the dictation begins', () => {
    const state = applyVoiceDictationPhase(
      { level: 0.8, note: { kind: 'transcript', text: 'antes' } },
      { phase: 'listening' },
    );

    expect(state).toEqual({ level: null, note: null });
  });

  it('draws the level of the voice being heard', () => {
    const state = applyVoiceDictationPhase(initialVoiceDictationViewState(), {
      phase: 'waveform',
      energy: 0.42,
    });

    expect(state.level).toBe(0.42);
  });

  it('drops the level when the capture ends', () => {
    const listening = applyVoiceDictationPhase(initialVoiceDictationViewState(), {
      phase: 'waveform',
      energy: 0.42,
    });

    const state = applyVoiceDictationPhase(listening, { phase: 'capture-ended' });

    expect(state.level).toBeNull();
  });

  it('keeps the transcript the operator said', () => {
    const state = applyVoiceDictationPhase(initialVoiceDictationViewState(), {
      phase: 'transcript',
      text: 'olá mundo',
    });

    expect(state.note).toEqual({ kind: 'transcript', text: 'olá mundo' });
  });

  it('reports the outcome of the dictation', () => {
    const state = applyVoiceDictationPhase(initialVoiceDictationViewState(), {
      phase: 'result',
      status: 'completed',
      transcript: 'olá mundo',
      error: null,
    });

    expect(state.note).toEqual({ kind: 'outcome', status: 'completed', error: null });
    expect(state.level).toBeNull();
  });

  it('keeps the note of the dictation when the capture ends', () => {
    const withTranscript = applyVoiceDictationPhase(initialVoiceDictationViewState(), {
      phase: 'transcript',
      text: 'olá mundo',
    });

    const state = applyVoiceDictationPhase(withTranscript, { phase: 'capture-ended' });

    expect(state.note).toEqual({ kind: 'transcript', text: 'olá mundo' });
  });
});
