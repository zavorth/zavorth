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
 *
 * This module resolves **keys**, not sentences. The catalogue of the design
 * system owns the words; the island only says which ones it needs.
 */

import type { MessageKey, Translator } from '@zavorth/ui';

import type { VoiceIslandState } from './VoiceDictationState';

/**
 * A piece of copy.
 *
 * It is either a key of the catalogue or a sentence the runtime owns. The
 * island resolves it with the translator of the surface it lives in.
 */
export type VoiceCopy =
  | { readonly kind: 'key'; readonly key: MessageKey }
  | { readonly kind: 'text'; readonly text: string };

/**
 * The capability each consent scope unlocks.
 *
 * The scopes are named by the runtime, which is the one that checked the
 * consent: the island never guesses which permission the operator still
 * owes, it only says what the known permission does.
 */
const VOICE_CONSENT_ABILITY_KEYS: Record<string, MessageKey> = {
  'voice-capture-local': 'voice.consent.ability.capture',
  'voice-paste-external': 'voice.consent.ability.paste',
  'voice-mute-other-apps': 'voice.consent.ability.mute',
};

/** Resolves a piece of copy with the translator of the surface. */
export function resolveVoiceCopy(copy: VoiceCopy, t: Translator): string {
  return copy.kind === 'text' ? copy.text : t(copy.key);
}

/**
 * The copy the island shows while the dictation runs.
 *
 * It is `null` when the island has nothing to say: a finished dictation is
 * told by its transcript and by the toast that follows it.
 */
export function voiceActivityCopy(state: VoiceIslandState): VoiceCopy | null {
  if (state.status === 'listening') {
    return { kind: 'key', key: 'voice.island.listening' };
  }
  if (state.status === 'transcribing') {
    return { kind: 'key', key: 'voice.island.transcribing' };
  }
  if (state.status === 'failed' && state.failure?.kind === 'capture') {
    return { kind: 'key', key: 'voice.error.capture' };
  }
  return null;
}

/**
 * The copy of the toast that follows a finished dictation.
 *
 * A refused consent has no toast: the island asks for the permission
 * instead, and a toast that says "denied" would only repeat it.
 */
export function voiceOutcomeCopy(state: VoiceIslandState): VoiceCopy | null {
  if (state.outcome === null) {
    return null;
  }

  if (state.outcome === 'completed') {
    return { kind: 'key', key: 'voice.status.completed' };
  }
  if (state.outcome === 'copied') {
    return { kind: 'key', key: 'voice.status.copied' };
  }
  if (state.outcome === 'empty-transcript') {
    return { kind: 'key', key: 'voice.status.emptyTranscript' };
  }
  if (state.outcome === 'consent-denied') {
    return null;
  }
  if (state.outcome === 'provider-unavailable') {
    return { kind: 'key', key: 'voice.status.providerUnavailable' };
  }

  const message = state.failure?.kind === 'runtime' ? state.failure.message : '';
  return message.length > 0
    ? { kind: 'text', text: message }
    : { kind: 'key', key: 'voice.status.failed' };
}

/** The copy of one capability the operator has to grant. */
export function voiceConsentAbilityCopy(scope: string): MessageKey {
  return VOICE_CONSENT_ABILITY_KEYS[scope] ?? 'voice.consent.ability.unknown';
}
