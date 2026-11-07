/**
 * Voice dictation copy — what the island says about the dictation.
 *
 * The island owns the copy: the runtime sends codes and content, never
 * sentences, because a surface that speaks many languages cannot show an
 * English sentence the runtime happened to write.
 *
 * The one exception is the **error**, which the runtime owns: it carries the
 * recipe ("no model configured — configure this"), and rewriting it here
 * would throw that recipe away.
 */

import type { VoiceDictationNote } from '../domain/voice-dictation-state';

/** The line the island shows for a note. */
export function describeVoiceDictationNote(note: VoiceDictationNote | null): string | null {
  if (!note) {
    return null;
  }

  if (note.kind === 'transcript') {
    return note.text;
  }

  switch (note.status) {
    case 'completed':
      return 'Pasted into the focused field.';
    case 'copied':
      return 'The focused app refused the text; it stays in the clipboard.';
    case 'empty-transcript':
      return 'No speech was recognized.';
    case 'consent-denied':
      return 'Zavorth needs your permission before it writes outside the app.';
    case 'provider-unavailable':
    case 'failed':
      return note.error ?? 'The dictation failed.';
    default:
      return note.error ?? 'The dictation finished.';
  }
}
