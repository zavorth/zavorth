import { describe, expect, it } from 'vitest';

import { describeVoiceDictationNote } from './voice-dictation-copy';

describe('describeVoiceDictationNote', () => {
  it('says nothing when there is nothing to say', () => {
    expect(describeVoiceDictationNote(null)).toBeNull();
  });

  it('shows the transcript as the operator said it', () => {
    expect(describeVoiceDictationNote({ kind: 'transcript', text: 'olá mundo' })).toBe('olá mundo');
  });

  it('tells the operator the text was pasted', () => {
    expect(
      describeVoiceDictationNote({ kind: 'outcome', status: 'completed', error: null }),
    ).toBe('Pasted into the focused field.');
  });

  it('tells the operator the text stayed in the clipboard', () => {
    expect(
      describeVoiceDictationNote({ kind: 'outcome', status: 'copied', error: null }),
    ).toBe('The focused app refused the text; it stays in the clipboard.');
  });

  it('tells the operator nothing was recognized', () => {
    expect(
      describeVoiceDictationNote({ kind: 'outcome', status: 'empty-transcript', error: null }),
    ).toBe('No speech was recognized.');
  });

  it('tells the operator the permission is missing', () => {
    expect(
      describeVoiceDictationNote({ kind: 'outcome', status: 'consent-denied', error: null }),
    ).toBe('Zavorth needs your permission before it writes outside the app.');
  });

  it('shows the recipe the runtime owns when the dictation failed', () => {
    expect(
      describeVoiceDictationNote({
        kind: 'outcome',
        status: 'provider-unavailable',
        error: 'Audio STT is not configured.',
      }),
    ).toBe('Audio STT is not configured.');
  });

  it('never leaves the operator without a message', () => {
    expect(
      describeVoiceDictationNote({ kind: 'outcome', status: 'failed', error: null }),
    ).toBe('The dictation failed.');
  });
});
