import { describe, it, expect } from '@jest/globals';

import { VoiceDictationConsentAdapter } from '../../../../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationConsentAdapter.js';
import {
  VoiceConsentService,
  type ConsentRecord,
  type ConsentServiceStorage,
} from '../../../../../../../src/domain/channels/voice/VoiceConsentService.js';
import { VOICE_DICTATION_CONSENT_SCOPES } from '../../../../../../../src/contracts/voice/VoiceDictationContract.js';

function createConsentService(): VoiceConsentService {
  const records = new Map<string, ConsentRecord>();
  const storage: ConsentServiceStorage = {
    load: (userId: string, scope: string) => records.get(`${userId}::${scope}`) ?? null,
    save: (record: ConsentRecord) => {
      records.set(`${record.userId}::${record.scope}`, record);
    },
  };
  return new VoiceConsentService(storage);
}

describe('VoiceDictationConsentAdapter (the port bound to the voice grants)', () => {
  it('reports every capability the dictation knows', async () => {
    const adapter = new VoiceDictationConsentAdapter({
      consent: createConsentService(),
      userId: 'user-1',
    });

    const snapshot = await adapter.load();

    expect(snapshot.records.map((record) => record.scope)).toEqual([
      ...VOICE_DICTATION_CONSENT_SCOPES,
    ]);
  });

  it('reports a capability that was never granted as pending', async () => {
    const adapter = new VoiceDictationConsentAdapter({
      consent: createConsentService(),
      userId: 'user-1',
    });

    const snapshot = await adapter.load();

    expect(snapshot.records.every((record) => record.state === 'pending')).toBe(true);
  });

  it('reports the acceptance of one capability without touching the others', async () => {
    const consent = createConsentService();
    consent.accept({ userId: 'user-1', scope: 'voice-capture-local' });
    const adapter = new VoiceDictationConsentAdapter({ consent, userId: 'user-1' });

    const snapshot = await adapter.load();

    const capture = snapshot.records.find((record) => record.scope === 'voice-capture-local');
    const paste = snapshot.records.find((record) => record.scope === 'voice-paste-external');
    expect(capture?.state).toBe('accepted');
    expect(paste?.state).toBe('pending');
  });

  it('reports a revoked capability as revoked', async () => {
    const consent = createConsentService();
    consent.accept({ userId: 'user-1', scope: 'voice-paste-external' });
    consent.revoke('user-1', 'voice-paste-external');
    const adapter = new VoiceDictationConsentAdapter({ consent, userId: 'user-1' });

    const snapshot = await adapter.load();

    const paste = snapshot.records.find((record) => record.scope === 'voice-paste-external');
    expect(paste?.state).toBe('revoked');
  });

  it('carries the version of the grant', async () => {
    const consent = createConsentService();
    consent.accept({ userId: 'user-1', scope: 'voice-capture-local', version: '2.0' });
    const adapter = new VoiceDictationConsentAdapter({ consent, userId: 'user-1' });

    const snapshot = await adapter.load();

    expect(snapshot.records[0].version).toBe('2.0');
  });

  it('carries the moment the grant changed', async () => {
    const consent = createConsentService();
    consent.accept({ userId: 'user-1', scope: 'voice-capture-local' });
    const adapter = new VoiceDictationConsentAdapter({ consent, userId: 'user-1' });

    const snapshot = await adapter.load();

    expect(snapshot.records[0].updatedAt).not.toBeNull();
  });

  it('answers with the grants of the operator it serves', async () => {
    const consent = createConsentService();
    consent.accept({ userId: 'user-1', scope: 'voice-capture-local' });
    const adapter = new VoiceDictationConsentAdapter({ consent, userId: 'user-2' });

    const snapshot = await adapter.load();

    expect(snapshot.records.every((record) => record.state === 'pending')).toBe(true);
  });
});
