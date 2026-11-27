import { describe, expect, it } from 'vitest';

import { describeVoiceConsentRequest, describeVoiceDictationNote } from '../../src/app/island/presentation/voice-dictation-copy';

describe('describeVoiceDictationNote', () => {
  it('says nothing when there is nothing to say', () => {
    expect(describeVoiceDictationNote(null)).toBeNull();
  });

  it('shows the transcript as the operator said it', () => {
    expect(describeVoiceDictationNote({ kind: 'transcript', text: 'olá mundo' })).toBe('olá mundo');
  });

  it('tells the operator the text was pasted', () => {
    expect(
      describeVoiceDictationNote({
        kind: 'outcome',
        status: 'completed',
        error: null,
        pendingConsentScopes: [],
      }),
    ).toBe('Pasted into the focused field.');
  });

  it('tells the operator the text stayed in the clipboard', () => {
    expect(
      describeVoiceDictationNote({
        kind: 'outcome',
        status: 'copied',
        error: null,
        pendingConsentScopes: [],
      }),
    ).toBe('The focused app refused the text; it stays in the clipboard.');
  });

  it('tells the operator nothing was recognized', () => {
    expect(
      describeVoiceDictationNote({
        kind: 'outcome',
        status: 'empty-transcript',
        error: null,
        pendingConsentScopes: [],
      }),
    ).toBe('No speech was recognized.');
  });

  it('tells the operator the permission is missing', () => {
    expect(
      describeVoiceDictationNote({
        kind: 'outcome',
        status: 'consent-denied',
        error: null,
        pendingConsentScopes: ['voice-paste-external'],
      }),
    ).toBe('Zavorth needs your permission to write the dictated text into the focused app.');
  });

  it('names every capability the dictation is waiting for', () => {
    expect(
      describeVoiceConsentRequest(['voice-capture-local', 'voice-paste-external']),
    ).toBe(
      'Zavorth needs your permission to use the microphone and write the dictated text into the focused app.',
    );
  });

  it('never guesses a capability it does not know', () => {
    expect(describeVoiceConsentRequest(['voice-from-the-future'])).toBe(
      'Zavorth needs your permission before it writes outside the app.',
    );
  });

  it('never leaves the operator without a message when no capability is named', () => {
    expect(describeVoiceConsentRequest([])).toBe(
      'Zavorth needs your permission before it writes outside the app.',
    );
  });

  it('shows the recipe the runtime owns when the dictation failed', () => {
    expect(
      describeVoiceDictationNote({
        kind: 'outcome',
        status: 'provider-unavailable',
        error: 'Audio STT is not configured.',
        pendingConsentScopes: [],
      }),
    ).toBe('Audio STT is not configured.');
  });

  it('never leaves the operator without a message', () => {
    expect(
      describeVoiceDictationNote({
        kind: 'outcome',
        status: 'failed',
        error: null,
        pendingConsentScopes: [],
      }),
    ).toBe('The dictation failed.');
  });
});
