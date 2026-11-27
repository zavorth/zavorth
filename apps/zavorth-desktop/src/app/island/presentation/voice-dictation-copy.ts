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

/** What each capability lets Zavorth do, in the operator's words. */
const VOICE_CONSENT_ABILITIES: Record<string, string> = {
  'voice-capture-local': 'use the microphone',
  'voice-paste-external': 'write the dictated text into the focused app',
  'voice-mute-other-apps': 'mute other applications while dictating',
};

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
      return describeVoiceConsentRequest(note.pendingConsentScopes);
    case 'provider-unavailable':
    case 'failed':
      return note.error ?? 'The dictation failed.';
    default:
      return note.error ?? 'The dictation finished.';
  }
}

/**
 * What the island says when the dictation needs a permission.
 *
 * The capabilities are named by the runtime, which is the one that checked
 * them: the island never guesses which permission the operator still owes.
 */
export function describeVoiceConsentRequest(scopes: readonly string[]): string {
  if (scopes.length === 0) {
    return 'Zavorth needs your permission before it writes outside the app.';
  }

  const abilities = scopes
    .map((scope) => VOICE_CONSENT_ABILITIES[scope])
    .filter((ability): ability is string => Boolean(ability));

  if (abilities.length === 0) {
    return 'Zavorth needs your permission before it writes outside the app.';
  }

  return `Zavorth needs your permission to ${abilities.join(' and ')}.`;
}

/** What the island says after the operator granted the permission. */
export function describeVoiceConsentGranted(): string {
  return 'Allowed. Dictate again.';
}
