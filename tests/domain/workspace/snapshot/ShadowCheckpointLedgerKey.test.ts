import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ShadowCheckpointStoreService } from '../../../../src/domain/workspace/snapshot/ShadowCheckpointStoreService.js';
import { SessionTimelineNavigatorService } from '../../../../src/domain/execution/infrastructure/sessions/SessionTimelineNavigatorService.js';
import { SessionEventJournal } from '../../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';
import { SessionJournalProjection } from '../../../../src/domain/execution/infrastructure/sessions/SessionJournalProjection.js';
import { SessionForkService } from '../../../../src/domain/execution/infrastructure/sessions/SessionForkService.js';
import { bindSessionForkRuntime } from '../../../../src/shared/infrastructure/storage/SessionForkRuntime.js';
import { SessionPersistenceService, type StoredSession } from '../../../../src/shared/infrastructure/storage/SessionPersistenceService.js';

describe('ShadowCheckpointStoreService - Ledger Key Binding & Safe Restore', () => {
  let tempDir: string;
  let storeRoot: string;
  let projectRoot: string;
  let journal: SessionEventJournal;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-checkpoint-test-'));
    storeRoot = path.join(tempDir, '.shadow-store');
    projectRoot = path.join(tempDir, 'workspace');
    fs.mkdirSync(projectRoot, { recursive: true });
    journal = new SessionEventJournal({ dbPath: path.join(tempDir, 'events.db') });
    bindSessionForkRuntime(new SessionForkService(journal, new SessionJournalProjection(journal)));
  });

  afterEach(() => {
    bindSessionForkRuntime(null);
    journal.close();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // cleanup safety
    }
  });

  it('creates checkpoint with unique ledger key and retrieves it cleanly', () => {
    const service = new ShadowCheckpointStoreService({ storeRoot, projectRoot });
    const targetFile = path.join(projectRoot, 'config.json');
    fs.writeFileSync(targetFile, JSON.stringify({ version: '1.0' }));

    const ledgerKey = 'receipt:session-99:turn-3';
    const manifest = service.createCheckpointWithLedgerKey(['config.json'], ledgerKey, 'Pre-mutation backup');

    expect(manifest.ledgerKey).toBe(ledgerKey);
    expect(manifest.receiptArtifactKind).toBe('checkpoint.ledger.receipt');
    expect(manifest.entries).toHaveLength(1);

    // Retrieve via ledger key
    const retrieved = service.getCheckpointByLedgerKey(ledgerKey);
    expect(retrieved).toBeDefined();
    expect(retrieved?.checkpointId).toBe(manifest.checkpointId);
    expect(retrieved?.ledgerKey).toBe(ledgerKey);
  });

  it('safely restores files from ledger key after accidental corruption', () => {
    const service = new ShadowCheckpointStoreService({ storeRoot, projectRoot });
    const targetFile = path.join(projectRoot, 'source.ts');
    fs.writeFileSync(targetFile, 'const x = 42;');

    const ledgerKey = 'receipt:session-100:turn-5';
    service.createCheckpointWithLedgerKey(['source.ts'], ledgerKey);

    // Mutate/corrupt file
    fs.writeFileSync(targetFile, 'CORRUPTED');
    expect(fs.readFileSync(targetFile, 'utf8')).toBe('CORRUPTED');

    // Restore using ledger key
    const restoreResult = service.restoreFromLedgerKey(ledgerKey);
    expect(restoreResult.success).toBe(true);
    expect(restoreResult.restoredFiles).toContain('source.ts');
    expect(fs.readFileSync(targetFile, 'utf8')).toBe('const x = 42;');
  });

  it('returns failure result when restoring non-existent ledger key', () => {
    const service = new ShadowCheckpointStoreService({ storeRoot, projectRoot });
    const restoreResult = service.restoreFromLedgerKey('non-existent-key');
    expect(restoreResult.success).toBe(false);
    expect(restoreResult.errors[0]).toContain("No checkpoint found matching ledger key");
  });

  it('binds checkpoint ledger key when SessionTimelineNavigator forks from turn with checkpointFiles', () => {
    const sessionId = 'ses_orig_123';
    const targetFile = path.join(projectRoot, 'state.json');
    fs.writeFileSync(targetFile, '{"state": "v1"}');

    const session: StoredSession = {
      id: sessionId,
      title: 'Original Session',
      directory: projectRoot,
      model: 'test-model',
      variant: 'medium',
      cost: 0,
      costStatus: 'complete',
      unpricedTurns: 0,
      tokens: { input: 0, output: 0, reasoning: 0, cache_read: 0, cache_write: 0 },
      todos: [],
      messagesCount: 2,
      timeCreated: new Date().toISOString(),
      timeUpdated: new Date().toISOString(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [
        { id: 'm1', role: 'user', content: 'hello', timestamp: new Date().toISOString() },
        { id: 'm2', role: 'assistant', content: 'world', timestamp: new Date().toISOString() },
      ],
    };
    SessionPersistenceService.saveSession(session);

    const navigator = new SessionTimelineNavigatorService();
    const forkResult = navigator.forkFromTurn(sessionId, 2, {
      customTitle: 'Forked with Ledger Key',
      checkpointFiles: [targetFile],
    });

    expect(forkResult.success).toBe(true);
    expect(forkResult.checkpointLedgerKey).toBe(`session:${sessionId}:turn:2`);
  });
});
