/**
 * Voice dictation consent adapter — the port of the dictation core bound to
 * the voice consent service.
 *
 * The adapter reports what the operator granted, capability by capability. It
 * does not decide what is allowed: the consent policy of the core reads the
 * snapshot and decides, and the consent service owns the grant itself.
 */

import {
  VOICE_DICTATION_CONSENT_SCOPES,
  type VoiceDictationConsentPort,
  type VoiceDictationConsentScope,
  type VoiceDictationConsentSnapshot,
} from '../../../../../../contracts/voice/VoiceDictationContract.js';
import type { VoiceConsentService } from '../../../../voice/VoiceConsentService.js';

export type VoiceDictationConsentAdapterOptions = {
  consent: Pick<VoiceConsentService, 'getStatus'>;
  /** The operator the grants belong to. */
  userId: string;
};

export class VoiceDictationConsentAdapter implements VoiceDictationConsentPort {
  private readonly consent: Pick<VoiceConsentService, 'getStatus'>;
  private readonly userId: string;

  constructor(options: VoiceDictationConsentAdapterOptions) {
    this.consent = options.consent;
    this.userId = options.userId;
  }

  public async load(): Promise<VoiceDictationConsentSnapshot> {
    return {
      records: VOICE_DICTATION_CONSENT_SCOPES.map((scope) => this.recordOf(scope)),
    };
  }

  private recordOf(scope: VoiceDictationConsentScope): {
    scope: VoiceDictationConsentScope;
    state: 'pending' | 'accepted' | 'revoked';
    version: string;
    updatedAt: string | null;
  } {
    const status = this.consent.getStatus(this.userId, scope);
    return {
      scope,
      state: status.status,
      version: status.version,
      updatedAt: status.acceptedAt || status.revokedAt,
    };
  }
}
