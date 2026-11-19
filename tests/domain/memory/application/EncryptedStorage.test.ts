import { InMemoryEncryptedStorage } from '../../../../src/domain/memory/infrastructure/persistence/InMemoryEncryptedStorage.js';
import type { MemoryKnowledgeRecord } from '../../../../src/contracts/core/SourceMemoryDocumentTerminalPackContract.js';

function createRecord(id: string, text: string): MemoryKnowledgeRecord {
  return {
    id,
    namespace: 'test',
    text,
    metadata: {},
    keywords: [],
    vector: [],
    vectorHash: '',
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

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
    const records: MemoryKnowledgeRecord[] = [createRecord('test-1', 'Test record')];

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
    const records: MemoryKnowledgeRecord[] = [createRecord('backup-test', 'Backup test')];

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

    const records: MemoryKnowledgeRecord[] = [createRecord('migrate-test', 'Migration test')];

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