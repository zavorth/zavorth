import { InMemoryEncryptedStorage } from '../../../../src/domain/memory/infrastructure/persistence/InMemoryEncryptedStorage.js';
import type { MemoryKnowledgeRecord } from '../../../../contracts/core/SourceMemoryDocumentTerminalPackContract.js';

describe('InMemoryEncryptedStorage', () => {
  let storage: InMemoryEncryptedStorage;

  beforeEach(async () => {
    storage = new InMemoryEncryptedStorage();
    await storage.initialize();
  });

  afterEach(async () => {
    await storage.close();
  });

  it('initializes and closes correctly', () => {
    expect(storage.isReady()).toBe(true);
  });

  it('writes and exports records', async () => {
    const records: MemoryKnowledgeRecord[] = [
      {
        id: 'test-1',
        namespace: 'test',
        text: 'Test record',
        vector_json: '[]',
        evidenceRefs: ['ev-1'],
        updatedAt: new Date().toISOString(),
        confidence: 0.9,
      },
    ];

    await storage.write(records);
    const exported = await storage.exportAll();

    expect(exported).toHaveLength(1);
    expect(exported[0].text).toBe('Test record');
  });

  it('reports encryption status', async () => {
    const status = await storage.getEncryptionStatus();

    expect(status.contentEncrypted).toBe(true);
    expect(status.atRestEncryptionMode).toBe('field');
    expect(status.fullFileEncrypted).toBe(false);
    expect(status.fullFileEncryptionStatus).toBe('off');
    expect(status.safeForDailyUse).toBe(true);
  });

  it('creates and restores backups', async () => {
    const records: MemoryKnowledgeRecord[] = [
      {
        id: 'backup-test',
        namespace: 'test',
        text: 'Backup test',
        vector_json: '[]',
        evidenceRefs: ['ev-1'],
        updatedAt: new Date().toISOString(),
        confidence: 0.9,
      },
    ];

    await storage.write(records);
    await storage.createBackup('/tmp/test-backup.json');

    const newStorage = new InMemoryEncryptedStorage();
    await newStorage.initialize();
    await newStorage.restoreFromBackup('/tmp/test-backup.json');

    const restored = await newStorage.exportAll();
    expect(restored).toHaveLength(1);
    expect(restored[0].text).toBe('Backup test');

    await newStorage.close();
  });

  it('migrates from another storage', async () => {
    const sourceStorage = new InMemoryEncryptedStorage();
    await sourceStorage.initialize();

    const records: MemoryKnowledgeRecord[] = [
      {
        id: 'migrate-test',
        namespace: 'test',
        text: 'Migration test',
        vector_json: '[]',
        evidenceRefs: ['ev-1'],
        updatedAt: new Date().toISOString(),
        confidence: 0.9,
      },
    ];

    await sourceStorage.write(records);

    const targetStorage = new InMemoryEncryptedStorage();
    await targetStorage.initialize();

    const result = await targetStorage.migrate(sourceStorage, 'test-key');

    expect(result.status).toBe('applied');
    expect(result.recordsMigrated).toBe(1);
    expect(result.fullFileEncrypted).toBe(false);

    await sourceStorage.close();
  });
});