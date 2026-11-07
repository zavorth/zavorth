import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { VoiceConsentFileStorage } from '../../../../../../src/domain/channels/infrastructure/adapters/voice/VoiceConsentFileStorage.js';
import type { ConsentRecord } from '../../../../../../src/domain/channels/voice/VoiceConsentService.js';

describe('VoiceConsentFileStorage (the grant outlives the process)', () => {
  let root: string;
  let filePath: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-consent-'));
    filePath = path.join(root, 'consent.json');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('reports no grant when nothing was stored yet', () => {
    const storage = new VoiceConsentFileStorage(filePath);

    expect(storage.load('user-1', 'voice-capture-local')).toBeNull();
  });

  it('round-trips a grant', () => {
    const storage = new VoiceConsentFileStorage(filePath);
    const record: ConsentRecord = {
      id: 'consent-1',
      userId: 'user-1',
      status: 'accepted',
      acceptedAt: '2026-11-07T10:00:00.000Z',
      revokedAt: null,
      scope: 'voice-capture-local',
      version: '1.0',
    };

    storage.save(record);

    expect(storage.load('user-1', 'voice-capture-local')).toEqual(record);
  });

  it('keeps the grants of different capabilities apart', () => {
    const storage = new VoiceConsentFileStorage(filePath);
    storage.save({
      id: 'consent-1',
      userId: 'user-1',
      status: 'accepted',
      acceptedAt: '2026-11-07T10:00:00.000Z',
      revokedAt: null,
      scope: 'voice-capture-local',
      version: '1.0',
    });
    storage.save({
      id: 'consent-2',
      userId: 'user-1',
      status: 'revoked',
      acceptedAt: '2026-11-07T10:00:00.000Z',
      revokedAt: '2026-11-07T11:00:00.000Z',
      scope: 'voice-paste-external',
      version: '1.0',
    });

    expect(storage.load('user-1', 'voice-capture-local')?.status).toBe('accepted');
    expect(storage.load('user-1', 'voice-paste-external')?.status).toBe('revoked');
  });

  it('keeps the grants of different users apart', () => {
    const storage = new VoiceConsentFileStorage(filePath);
    storage.save({
      id: 'consent-1',
      userId: 'user-1',
      status: 'accepted',
      acceptedAt: '2026-11-07T10:00:00.000Z',
      revokedAt: null,
      scope: 'voice-capture-local',
      version: '1.0',
    });

    expect(storage.load('user-2', 'voice-capture-local')).toBeNull();
  });

  it('fails closed when the stored file cannot be read', () => {
    fs.writeFileSync(filePath, '{ not json', 'utf8');
    const storage = new VoiceConsentFileStorage(filePath);

    expect(storage.load('user-1', 'voice-capture-local')).toBeNull();
  });

  it('ignores a stored record that does not hold the shape of a grant', () => {
    fs.writeFileSync(
      filePath,
      JSON.stringify({
        version: 'voice-consent/v1',
        records: [{ id: 'broken', userId: 'user-1', scope: 'voice-capture-local' }],
      }),
      'utf8',
    );
    const storage = new VoiceConsentFileStorage(filePath);

    expect(storage.load('user-1', 'voice-capture-local')).toBeNull();
  });

  it('leaves no temporary file behind', () => {
    const storage = new VoiceConsentFileStorage(filePath);
    storage.save({
      id: 'consent-1',
      userId: 'user-1',
      status: 'accepted',
      acceptedAt: '2026-11-07T10:00:00.000Z',
      revokedAt: null,
      scope: 'voice-capture-local',
      version: '1.0',
    });

    expect(fs.readdirSync(root)).toEqual(['consent.json']);
  });
});
