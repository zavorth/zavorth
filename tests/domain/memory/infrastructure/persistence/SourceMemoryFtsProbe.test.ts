import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SqliteFtsMemoryBackend } from '../../../../../src/domain/memory/infrastructure/persistence/SqliteFtsMemoryAdapter.js';
import { SourceMemoryDocumentTerminalPackService } from '../../../../../src/domain/memory/application/SourceMemoryDocumentTerminalPackService.js';

describe('SourceMemoryDocumentTerminalPackService FTS probe', () => {
  it('reports lexical FTS receipts alongside vector receipts', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-source-fts-'));
    try {
      const service = new SourceMemoryDocumentTerminalPackService({
        now: () => new Date('2026-05-05T17:00:00.000Z'),
        sourceRoot: tempRoot,
        zavorthRoot: tempRoot,
        memoryBackend: undefined,
        memoryDbPath: ':memory:',
        ftsMemoryDbPath: ':memory:',
      });
      const snapshot = await service.buildSnapshot({ sourceRoot: tempRoot, zavorthRoot: tempRoot });
      expect(snapshot.memory.backendId).toBeTruthy();
      expect(snapshot.memory.fts?.backendId).toBe('sqlite-fts-memory-backend');
      expect(snapshot.memory.fts?.writeReceipt.status).toBe('applied');
      expect(snapshot.memory.fts?.resultCount).toBeGreaterThan(0);
      expect(snapshot.summary.memoryReceipts).toBe(4);
    } finally {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it('accepts an injected FTS backend', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-source-fts-injected-'));
    const backend = new SqliteFtsMemoryBackend({ dbPath: ':memory:' });
    try {
      const service = new SourceMemoryDocumentTerminalPackService({
        now: () => new Date('2026-05-05T17:00:00.000Z'),
        sourceRoot: tempRoot,
        zavorthRoot: tempRoot,
        memoryDbPath: ':memory:',
        ftsMemoryBackend: backend,
      });
      const snapshot = await service.buildSnapshot({ sourceRoot: tempRoot, zavorthRoot: tempRoot });
      expect(snapshot.memory.fts?.writeReceipt.status).toBe('applied');
    } finally {
      backend.close();
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
