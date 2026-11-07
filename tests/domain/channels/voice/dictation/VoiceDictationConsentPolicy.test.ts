import { decideVoiceDictationConsent } from '../../../../../src/domain/channels/voice/dictation/VoiceDictationConsentPolicy.js';
import type { VoiceDictationConsentSnapshot } from '../../../../../src/contracts/voice/VoiceDictationContract.js';

describe('VoiceDictationConsentPolicy', () => {
  it('refuses a scope that was never granted', () => {
    const decision = decideVoiceDictationConsent({ records: [] }, ['voice-capture-local']);

    expect(decision.allowed).toBe(false);
    expect(decision.pending).toEqual(['voice-capture-local']);
    expect(decision.accepted).toEqual([]);
  });

  it('accepts a scope that was granted and refuses a revoked one', () => {
    const snapshot: VoiceDictationConsentSnapshot = {
      records: [
        { scope: 'voice-capture-local', state: 'accepted', version: '1.0', updatedAt: '2026-11-06T10:00:00.000Z' },
        { scope: 'voice-paste-external', state: 'revoked', version: '1.0', updatedAt: '2026-11-06T10:00:00.000Z' },
      ],
    };

    const capture = decideVoiceDictationConsent(snapshot, ['voice-capture-local']);
    expect(capture.allowed).toBe(true);
    expect(capture.accepted).toEqual(['voice-capture-local']);

    const paste = decideVoiceDictationConsent(snapshot, ['voice-paste-external']);
    expect(paste.allowed).toBe(false);
    expect(paste.revoked).toEqual(['voice-paste-external']);
    expect(paste.pending).toEqual([]);
  });

  it('requires every scope of the operation, not just one of them', () => {
    const snapshot: VoiceDictationConsentSnapshot = {
      records: [
        { scope: 'voice-capture-local', state: 'accepted', version: '1.0', updatedAt: null },
      ],
    };

    const decision = decideVoiceDictationConsent(snapshot, [
      'voice-capture-local',
      'voice-paste-external',
    ]);

    expect(decision.allowed).toBe(false);
    expect(decision.accepted).toEqual(['voice-capture-local']);
    expect(decision.pending).toEqual(['voice-paste-external']);
  });

  it('ignores an unknown scope instead of trusting it', () => {
    const snapshot = {
      records: [
        { scope: 'voice-everything', state: 'accepted', version: '1.0', updatedAt: null },
      ],
    } as unknown as VoiceDictationConsentSnapshot;

    const decision = decideVoiceDictationConsent(snapshot, ['voice-capture-local']);

    expect(decision.allowed).toBe(false);
    expect(decision.pending).toEqual(['voice-capture-local']);
  });

  it('treats a duplicate record as the latest one', () => {
    const snapshot: VoiceDictationConsentSnapshot = {
      records: [
        { scope: 'voice-capture-local', state: 'accepted', version: '1.0', updatedAt: '2026-11-06T09:00:00.000Z' },
        { scope: 'voice-capture-local', state: 'revoked', version: '1.1', updatedAt: '2026-11-06T11:00:00.000Z' },
      ],
    };

    expect(decideVoiceDictationConsent(snapshot, ['voice-capture-local']).allowed).toBe(false);
  });
});
