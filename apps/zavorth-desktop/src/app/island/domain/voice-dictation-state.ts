/**
 * Voice dictation state — what the island knows about the dictation.
 *
 * The island owns the microphone and the surface; the main process owns the
 * decision. The island never decides what a phase means: it translates the
 * phase into the two facts it draws — the level of the voice being heard and
 * what the operator is told — and nothing else.
 *
 * The note is a **code**, not a sentence. The copy belongs to the surface
 * that shows it, so a surface that speaks many languages can say the same
 * thing in its own words.
 */

export type VoiceDictationOutcomeStatus =
  | 'completed'
  | 'copied'
  | 'empty-transcript'
  | 'consent-denied'
  | 'provider-unavailable'
  | 'failed';

export type VoiceDictationPhaseEvent =
  | { readonly phase: 'listening' }
  | { readonly phase: 'waveform'; readonly energy: number }
  | { readonly phase: 'capture-ended' }
  | { readonly phase: 'transcript'; readonly text: string }
  | {
      readonly phase: 'result';
      readonly status: VoiceDictationOutcomeStatus;
      readonly error: string | null;
      readonly pendingConsentScopes: readonly string[];
    };

/** What the island says about the dictation. */
export type VoiceDictationNote =
  | { kind: 'transcript'; text: string }
  | {
      kind: 'outcome';
      status: VoiceDictationOutcomeStatus;
      error: string | null;
      /** The capabilities whose grant was missing, when the consent refused it. */
      pendingConsentScopes: readonly string[];
    };

/** The facts the island draws. */
export type VoiceDictationViewState = {
  /** The level of the voice being heard, 0..1; null when nothing is heard. */
  level: number | null;
  /** What the island says about the dictation; null when it says nothing. */
  note: VoiceDictationNote | null;
};

/** The state of an island that is not dictating. */
export const initialVoiceDictationViewState = (): VoiceDictationViewState => ({
  level: null,
  note: null,
});

/**
 * The capabilities the operator still has to grant, if any.
 *
 * The list comes from the runtime, which is the one that checked the
 * consent: the island never guesses which permission is missing.
 */
export function pendingConsentScopesOf(note: VoiceDictationNote | null): string[] {
  if (!note || note.kind !== 'outcome' || note.status !== 'consent-denied') {
    return [];
  }
  return [...note.pendingConsentScopes];
}

/**
 * Applies one phase of the dictation to the state the island draws.
 *
 * The level is the truth about the microphone: it exists only while the
 * machine is recording, because a bar frozen at the last level would lie
 * about a capture that already ended.
 */
export function applyVoiceDictationPhase(
  state: VoiceDictationViewState,
  event: VoiceDictationPhaseEvent,
): VoiceDictationViewState {
  switch (event.phase) {
    case 'listening':
      // A new dictation starts from nothing: the note of the previous one
      // must not be read as the note of this one.
      return { level: null, note: null };
    case 'waveform':
      return { level: event.energy, note: state.note };
    case 'capture-ended':
      // The microphone is closed: nothing is being heard any more.
      return { level: null, note: state.note };
    case 'transcript':
      return { level: state.level, note: { kind: 'transcript', text: event.text } };
    case 'result':
      return {
        level: null,
        note: {
          kind: 'outcome',
          status: event.status,
          error: event.error,
          pendingConsentScopes: event.pendingConsentScopes,
        },
      };
    default:
      return state;
  }
}
