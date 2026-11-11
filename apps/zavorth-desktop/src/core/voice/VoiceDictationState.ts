/**
 * Voice dictation state — what the island knows about the dictation.
 *
 * The renderer owns the microphone and the surface; the main process owns the
 * decision. The island never decides what a phase means: it translates the
 * phase into the facts it draws — the level of the voice being heard, what
 * the operator is told, and what the operator still has to grant — and
 * nothing else.
 *
 * The translation is **pure**: a phase goes in, the state the island draws
 * comes out. The store keeps the reactive copy; this module keeps the truth.
 */

import type { VoiceDictationOutcomeStatus, VoiceDictationPhaseEvent } from '../bridge/DesktopBridge';

/** What the island is doing right now. */
export type VoiceIslandStatus =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'done'
  | 'failed';

/**
 * Why the dictation could not finish.
 *
 * A failure of the runtime carries the runtime's own words: it knows the
 * recipe ("no model configured — configure this"), and rewriting it here
 * would throw that recipe away. A failure of the capture is local, so the
 * island owns its copy.
 */
export type VoiceFailure =
  | { readonly kind: 'capture' }
  | { readonly kind: 'runtime'; readonly message: string };

/** The facts the island draws. */
export type VoiceIslandState = {
  /** The level of the voice being heard, 0..1; null when nothing is heard. */
  readonly level: number | null;
  /** What was heard; null while nothing was heard. */
  readonly transcript: string | null;
  /** What the island is doing right now. */
  readonly status: VoiceIslandStatus;
  /** How the dictation ended; null while it has not ended. */
  readonly outcome: VoiceDictationOutcomeStatus | null;
  /** Why the dictation failed; null while nothing failed. */
  readonly failure: VoiceFailure | null;
  /**
   * The capabilities the operator still has to grant.
   *
   * The list comes from the runtime, which is the one that checked the
   * consent: the island never guesses which permission is missing.
   */
  readonly pendingConsent: readonly string[];
  /**
   * The capabilities the operator granted during this dictation.
   *
   * The island keeps them so it can say what just happened instead of
   * asking again for a permission it already has.
   */
  readonly grantedConsent: readonly string[];
};

/** The state of an island that is not dictating. */
export const initialVoiceIslandState = (): VoiceIslandState => ({
  level: null,
  transcript: null,
  status: 'idle',
  outcome: null,
  failure: null,
  pendingConsent: [],
  grantedConsent: [],
});

/**
 * The status an outcome leaves the island in.
 *
 * A refused consent is not a failure of the dictation: the machine did its
 * job and asked for a permission. The island shows the request, so the
 * dictation itself ended.
 */
const statusOfOutcome = (outcome: VoiceDictationOutcomeStatus): VoiceIslandStatus => {
  if (outcome === 'provider-unavailable' || outcome === 'failed') {
    return 'failed';
  }
  return 'done';
};

/**
 * Applies one phase of the dictation to the state the island draws.
 *
 * The level is the truth about the microphone: it exists only while the
 * machine is recording, because a bar frozen at the last level would lie
 * about a capture that already ended.
 */
export function applyVoiceDictationPhase(
  state: VoiceIslandState,
  event: VoiceDictationPhaseEvent,
): VoiceIslandState {
  switch (event.phase) {
    case 'listening':
      // A new dictation starts from nothing: the note of the previous one
      // must not be read as the note of this one.
      return { ...initialVoiceIslandState(), status: 'listening' };
    case 'waveform':
      return { ...state, level: event.energy };
    case 'capture-ended':
      // The microphone is closed: nothing is being heard any more.
      return { ...state, level: null, status: 'transcribing' };
    case 'transcript':
      return { ...state, transcript: event.text };
    case 'result':
      return {
        ...state,
        level: null,
        transcript: event.transcript ?? state.transcript,
        status: statusOfOutcome(event.status),
        outcome: event.status,
        failure:
          event.status === 'failed' || event.status === 'provider-unavailable'
            ? { kind: 'runtime', message: event.error ?? '' }
            : null,
        pendingConsent: [...event.pendingConsentScopes],
      };
    default:
      return state;
  }
}
