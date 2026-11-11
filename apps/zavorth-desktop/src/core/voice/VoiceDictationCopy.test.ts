import { describe, expect, it } from 'vitest';
import { createDefaultTranslator } from '@zavorth/ui';

import {
  resolveVoiceCopy,
  voiceActivityCopy,
  voiceConsentAbilityCopy,
  voiceOutcomeCopy,
} from './VoiceDictationCopy';
import { initialVoiceIslandState } from './VoiceDictationState';
import type { VoiceIslandState } from './VoiceDictationState';

const stateWith = (changes: Partial<VoiceIslandState>): VoiceIslandState => ({
  ...initialVoiceIslandState(),
  ...changes,
});

describe('voice activity copy', () => {
  it('says the island is listening', () => {
    expect(voiceActivityCopy(stateWith({ status: 'listening' }))).toEqual({
      kind: 'key',
      key: 'voice.island.listening',
    });
  });

  it('says the words are being written', () => {
    expect(voiceActivityCopy(stateWith({ status: 'transcribing' }))).toEqual({
      kind: 'key',
      key: 'voice.island.transcribing',
    });
  });

  it('says the microphone could not be opened', () => {
    expect(
      voiceActivityCopy(stateWith({ status: 'failed', failure: { kind: 'capture' } })),
    ).toEqual({ kind: 'key', key: 'voice.error.capture' });
  });

  it('says nothing when there is nothing to say', () => {
    expect(voiceActivityCopy(initialVoiceIslandState())).toBeNull();
  });
});

describe('voice outcome copy', () => {
  it('says the text went to the focused field', () => {
    expect(voiceOutcomeCopy(stateWith({ outcome: 'completed' }))).toEqual({
      kind: 'key',
      key: 'voice.status.completed',
    });
  });

  it('says the text stayed in the clipboard', () => {
    expect(voiceOutcomeCopy(stateWith({ outcome: 'copied' }))).toEqual({
      kind: 'key',
      key: 'voice.status.copied',
    });
  });

  it('says no speech was recognized', () => {
    expect(voiceOutcomeCopy(stateWith({ outcome: 'empty-transcript' }))).toEqual({
      kind: 'key',
      key: 'voice.status.emptyTranscript',
    });
  });

  it('says nothing when the operator still owes a permission', () => {
    expect(voiceOutcomeCopy(stateWith({ outcome: 'consent-denied' }))).toBeNull();
  });

  it('keeps the recipe the runtime owns', () => {
    expect(
      voiceOutcomeCopy(
        stateWith({
          outcome: 'failed',
          failure: { kind: 'runtime', message: 'no model configured - configure this' },
        }),
      ),
    ).toEqual({ kind: 'text', text: 'no model configured - configure this' });
  });

  it('falls back to the catalogue when the runtime said nothing', () => {
    expect(voiceOutcomeCopy(stateWith({ outcome: 'failed' }))).toEqual({
      kind: 'key',
      key: 'voice.status.failed',
    });
  });

  it('says nothing when the dictation has not ended', () => {
    expect(voiceOutcomeCopy(initialVoiceIslandState())).toBeNull();
  });
});

describe('voice consent copy', () => {
  it('names what the microphone permission unlocks', () => {
    expect(voiceConsentAbilityCopy('voice-capture-local')).toBe('voice.consent.ability.capture');
  });

  it('names what the paste permission unlocks', () => {
    expect(voiceConsentAbilityCopy('voice-paste-external')).toBe('voice.consent.ability.paste');
  });

  it('says what an unknown capability is without pretending to know it', () => {
    expect(voiceConsentAbilityCopy('voice-something-new')).toBe('voice.consent.ability.unknown');
  });
});

describe('resolveVoiceCopy', () => {
  it('resolves a key with the translator of the surface', () => {
    const t = createDefaultTranslator();

    expect(resolveVoiceCopy({ kind: 'key', key: 'voice.island.listening' }, t)).toBe('Listening…');
  });

  it('keeps the words the runtime owns', () => {
    const t = createDefaultTranslator();

    expect(resolveVoiceCopy({ kind: 'text', text: 'no model configured' }, t)).toBe(
      'no model configured',
    );
  });
});
