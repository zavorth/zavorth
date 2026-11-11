/**
 * Voice island store — the reactive copy of what the island draws.
 *
 * The store owns no behavior: its actions only move the state. Everything
 * that decides something — what a phase means, when the microphone opens —
 * lives in the domain module or in the session that drives it.
 *
 * The store is the only thing the presentation subscribes to, so a surface
 * that draws the dictation never talks to the microphone.
 */

import { atom } from 'nanostores';

import type { VoiceDictationPhaseEvent } from '../bridge/DesktopBridge';
import { applyVoiceDictationPhase, initialVoiceIslandState } from './VoiceDictationState';
import type { VoiceIslandState } from './VoiceDictationState';

/** What the island draws right now. */
export const voiceIslandStore = atom<VoiceIslandState>(initialVoiceIslandState());

/**
 * Applies one phase of the dictation to the store.
 *
 * The phase is the only writer of the facts the runtime owns: the level,
 * the transcript, the outcome and the consent the operator still owes.
 */
export function publishVoicePhase(event: VoiceDictationPhaseEvent): void {
  voiceIslandStore.set(applyVoiceDictationPhase(voiceIslandStore.get(), event));
}

/**
 * Records that the operator granted one capability.
 *
 * The grant is a fact of this dictation: the island says what just happened
 * instead of asking again for a permission it already has.
 */
export function grantVoiceConsent(scope: string): void {
  const state = voiceIslandStore.get();
  voiceIslandStore.set({
    ...state,
    pendingConsent: state.pendingConsent.filter((pending) => pending !== scope),
    grantedConsent: state.grantedConsent.includes(scope)
      ? state.grantedConsent
      : [...state.grantedConsent, scope],
  });
}

/**
 * Records that the microphone could not be opened.
 *
 * The failure is local — the runtime never heard a word — so the island
 * owns its copy and the runtime's outcome stays untouched.
 */
export function failVoiceCapture(): void {
  voiceIslandStore.set({
    ...voiceIslandStore.get(),
    level: null,
    status: 'failed',
    outcome: null,
    failure: { kind: 'capture' },
    pendingConsent: [],
  });
}

/**
 * Puts the island back to silence.
 */
export function resetVoiceIsland(): void {
  voiceIslandStore.set(initialVoiceIslandState());
}

/**
 * Forgets how the dictation ended, and keeps what was heard.
 *
 * The toast goes away on its own, but the transcript is the operator's: it
 * stays until the next dictation replaces it.
 */
export function clearVoiceOutcome(): void {
  const state = voiceIslandStore.get();
  voiceIslandStore.set({ ...state, outcome: null, failure: null });
}
