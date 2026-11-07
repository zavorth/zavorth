/**
 * Voice dictation consent policy — which scopes a step needs and whether the
 * operator granted them.
 *
 * Consent is a set of scopes, not a boolean: capturing the microphone locally,
 * writing into another application and muting other applications are three
 * distinct capabilities, and each one needs its own grant. A scope that was
 * never granted is pending, not accepted — the absence of a record is not a
 * consent.
 */

import {
  VOICE_DICTATION_CONSENT_SCOPES,
  type VoiceDictationConsentScope,
  type VoiceDictationConsentSnapshot,
} from '../../../../contracts/voice/VoiceDictationContract.js';

export type VoiceDictationConsentDecision = {
  allowed: boolean;
  required: readonly VoiceDictationConsentScope[];
  accepted: readonly VoiceDictationConsentScope[];
  revoked: readonly VoiceDictationConsentScope[];
  pending: readonly VoiceDictationConsentScope[];
  reason: string;
};

const KNOWN_SCOPES = new Set<string>(VOICE_DICTATION_CONSENT_SCOPES);

export const decideVoiceDictationConsent = (
  snapshot: VoiceDictationConsentSnapshot,
  required: readonly VoiceDictationConsentScope[],
): VoiceDictationConsentDecision => {
  const latestState = new Map<VoiceDictationConsentScope, string>();
  for (const record of snapshot?.records ?? []) {
    if (!record || !KNOWN_SCOPES.has(record.scope)) {
      continue;
    }
    latestState.set(record.scope, record.state);
  }

  const requiredScopes = [...new Set(required)].filter((scope) => KNOWN_SCOPES.has(scope));
  const accepted: VoiceDictationConsentScope[] = [];
  const revoked: VoiceDictationConsentScope[] = [];
  const pending: VoiceDictationConsentScope[] = [];

  for (const scope of requiredScopes) {
    const state = latestState.get(scope);
    if (state === 'accepted') {
      accepted.push(scope);
    } else if (state === 'revoked') {
      revoked.push(scope);
    } else {
      pending.push(scope);
    }
  }

  const allowed = revoked.length === 0 && pending.length === 0;
  return {
    allowed,
    required: requiredScopes,
    accepted,
    revoked,
    pending,
    reason: allowed
      ? 'every required scope was granted'
      : revoked.length > 0
        ? 'a required scope was revoked'
        : 'a required scope was never granted',
  };
};
