import {
  VoiceConsentService,
  type ConsentRecord,
  type ConsentServiceStorage,
} from '../../../../src/domain/channels/voice/VoiceConsentService.js';

function createStorage(): { storage: ConsentServiceStorage; records: Map<string, ConsentRecord> } {
  const records = new Map<string, ConsentRecord>();
  const key = (userId: string, scope: string) => `${userId}::${scope}`;
  return {
    records,
    storage: {
      load: (userId: string, scope: string) => records.get(key(userId, scope)) || null,
      save: (record: ConsentRecord) => {
        records.set(key(record.userId, record.scope), record);
      },
    },
  };
}

describe('VoiceConsentService (a grant belongs to a capability, not to the user)', () => {
  it('starts pending on the capture scope by default', () => {
    const { storage } = createStorage();
    const service = new VoiceConsentService(storage);

    const status = service.getStatus('user-1');

    expect(status.status).toBe('pending');
    expect(status.scope).toBe('voice-capture-local');
    expect(service.isConsented('user-1')).toBe(false);
  });

  it('keeps the grants of different capabilities apart', () => {
    const { storage } = createStorage();
    const service = new VoiceConsentService(storage);

    service.accept({ userId: 'user-1', scope: 'voice-capture-local' });

    expect(service.isConsented('user-1', 'voice-capture-local')).toBe(true);
    expect(service.isConsented('user-1', 'voice-paste-external')).toBe(false);
    expect(service.isConsented('user-1', 'voice-mute-other-apps')).toBe(false);
  });

  it('revokes one capability without touching the others', () => {
    const { storage } = createStorage();
    const service = new VoiceConsentService(storage);

    service.accept({ userId: 'user-1', scope: 'voice-capture-local' });
    service.accept({ userId: 'user-1', scope: 'voice-paste-external' });

    service.revoke('user-1', 'voice-paste-external');

    expect(service.isConsented('user-1', 'voice-paste-external')).toBe(false);
    expect(service.isConsented('user-1', 'voice-capture-local')).toBe(true);
  });

  it('never lets a record of one capability answer for another', () => {
    const { storage } = createStorage();
    const service = new VoiceConsentService(storage);

    service.accept({ userId: 'user-1', scope: 'voice-capture-local' });

    // A storage that ignores the scope must not leak the capture grant into
    // the paste capability.
    const leakyStorage: ConsentServiceStorage = {
      load: (userId: string) => storage.load(userId, 'voice-capture-local'),
      save: storage.save,
    };
    const leakyService = new VoiceConsentService(leakyStorage);

    expect(leakyService.isConsented('user-1', 'voice-paste-external')).toBe(false);
  });

  it('refuses to revoke a capability that was never granted', () => {
    const { storage } = createStorage();
    const service = new VoiceConsentService(storage);

    expect(() => service.revoke('user-1', 'voice-paste-external')).toThrow(/not been accepted/i);
  });

  it('names the capability in the refusal', () => {
    const { storage } = createStorage();
    const service = new VoiceConsentService(storage);

    expect(() => service.ensureConsented('user-1', 'voice-paste-external')).toThrow(
      /voice-paste-external/,
    );
  });

  it('keeps the default scope for a request that does not name one', () => {
    const { storage } = createStorage();
    const service = new VoiceConsentService(storage);

    const record = service.accept({ userId: 'user-1' });

    expect(record.scope).toBe('voice-capture-local');
    expect(service.isConsented('user-1')).toBe(true);
  });
});
