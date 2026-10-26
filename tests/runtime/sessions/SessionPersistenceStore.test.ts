import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { SessionPersistenceStore } from '../../../src/domain/execution/infrastructure/sessions/SessionPersistenceStore.js';

describe('SessionPersistenceStore', () => {
  let store: SessionPersistenceStore;
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-test-'));
    store = new SessionPersistenceStore({ dbPath: tempDir });
  });

  afterEach(() => {
    try {
      store.close();
    } catch {
      // ignore
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('initializes sqlite database and legacy dirs', async () => {
    await store.initialize();
    expect(fs.existsSync(path.join(tempDir, 'sessions.sqlite'))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, 'sessions'))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, 'memory'))).toBe(true);
    expect(store.getDbFilePath()).toContain('sessions.sqlite');
  });

  it('migrates legacy JSON sessions into sqlite', async () => {
    const sessionsDir = path.join(tempDir, 'sessions');
    const memoryDir = path.join(tempDir, 'memory');
    fs.mkdirSync(sessionsDir, { recursive: true });
    fs.mkdirSync(memoryDir, { recursive: true });
    fs.writeFileSync(path.join(sessionsDir, 'legacy.json'), JSON.stringify({
      id: 'legacy_ses',
      status: 'active',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
      workspace: '/legacy',
      model: 'local',
      messageCount: 2,
      tokenUsage: { input: 10, output: 5 },
      metadata: { from: 'json' },
    }), 'utf8');
    fs.writeFileSync(path.join(memoryDir, 'legacy_ses.json'), JSON.stringify([
      {
        id: 'c1',
        sessionId: 'legacy_ses',
        content: 'legacy memory chunk',
        keywords: ['legacy'],
        timestamp: '2026-01-01T00:00:00Z',
        tokenCount: 3,
      },
    ]), 'utf8');

    const migrated = new SessionPersistenceStore({ dbPath: tempDir });
    await migrated.initialize();
    const session = await migrated.loadSession('legacy_ses');
    expect(session?.id).toBe('legacy_ses');
    expect(session?.metadata?.from).toBe('json');
    const chunks = await migrated.loadMemoryChunks('legacy_ses');
    expect(chunks).toHaveLength(1);
    expect(chunks[0].content).toMatch(/legacy memory/);
    migrated.close();
  });

  it('saves and loads session', async () => {
    await store.initialize();
    const state = {
      id: 'ses_test',
      status: 'active' as const,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      workspace: '/test',
      model: 'gpt-4o',
      messageCount: 10,
      tokenUsage: { input: 1000, output: 500 },
      metadata: {},
    };

    await store.saveSession(state);
    const loaded = await store.loadSession('ses_test');

    expect(loaded).not.toBeNull();
    expect(loaded?.id).toBe('ses_test');
    expect(loaded?.status).toBe('active');
  });

  it('returns null for non-existent session', async () => {
    const loaded = await store.loadSession('nonexistent');
    expect(loaded).toBeNull();
  });

  it('lists sessions', async () => {
    await store.initialize();
    await store.saveSession({
      id: 'ses_1',
      status: 'active',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      workspace: '/test',
      model: 'gpt-4o',
      messageCount: 5,
      tokenUsage: { input: 500, output: 250 },
      metadata: {},
    });

    const sessions = await store.listSessions();
    expect(sessions.length).toBe(1);
    expect(sessions[0].id).toBe('ses_1');
  });

  it('saves and loads memory chunks', async () => {
    await store.initialize();
    const chunks = [
      {
        id: 'chunk_1',
        sessionId: 'ses_test',
        content: 'Test memory',
        keywords: ['test'],
        timestamp: '2026-01-01T00:00:00Z',
        tokenCount: 10,
      },
    ];

    await store.saveMemoryChunks('ses_test', chunks);
    const loaded = await store.loadMemoryChunks('ses_test');

    expect(loaded.length).toBe(1);
    expect(loaded[0].id).toBe('chunk_1');
  });

  it('deletes session and memory', async () => {
    await store.initialize();
    await store.saveSession({
      id: 'ses_test',
      status: 'active',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      workspace: '/test',
      model: 'gpt-4o',
      messageCount: 5,
      tokenUsage: { input: 500, output: 250 },
      metadata: {},
    });

    await store.deleteSession('ses_test');
    const loaded = await store.loadSession('ses_test');
    expect(loaded).toBeNull();
  });

  it('returns stats', async () => {
    await store.initialize();
    const stats = await store.getStats();
    expect(stats.totalSessions).toBe(0);
    expect(stats.totalMemoryChunks).toBe(0);
  });

  describe('Transcript Ownership & Branching (F17.3)', () => {
    it('appends and loads transcript entries preserving ownerRef and tileId', async () => {
      await store.initialize();
      const sessionId = 'ses_transcript_test';

      await store.appendTranscriptEntry({
        entryId: 'e1',
        sessionId,
        branchId: 'main',
        ownerRef: 'agent_run_1',
        tileId: 'tile_center',
        role: 'user',
        content: 'Initial user prompt',
        createdAt: '2026-09-17T01:00:00.000Z',
      });

      await store.appendTranscriptEntry({
        entryId: 'e2',
        sessionId,
        branchId: 'main',
        parentEntryId: 'e1',
        ownerRef: 'agent_run_1',
        tileId: 'tile_center',
        role: 'assistant',
        content: 'Assistant reply',
        createdAt: '2026-09-17T01:01:00.000Z',
      });

      const transcript = await store.loadTranscript(sessionId, 'main');
      expect(transcript).toHaveLength(2);
      expect(transcript[0].entryId).toBe('e1');
      expect(transcript[0].ownerRef).toBe('agent_run_1');
      expect(transcript[0].tileId).toBe('tile_center');
      expect(transcript[1].parentEntryId).toBe('e1');
    });

    it('forks a branch from a specific entry, preserving owner by tile with receipt', async () => {
      await store.initialize();
      const sessionId = 'ses_fork_test';

      // Create 3 entries in main
      for (let i = 1; i <= 3; i++) {
        await store.appendTranscriptEntry({
          entryId: `m_${i}`,
          sessionId,
          branchId: 'main',
          ownerRef: 'lead_operator',
          tileId: 'tile_main',
          role: i % 2 === 1 ? 'user' : 'assistant',
          content: `Content ${i}`,
          createdAt: `2026-09-17T01:0${i}:00.000Z`,
        });
      }

      // Fork branch at m_2 for an alternative tile/owner exploration
      const forkReceipt = await store.forkBranch(
        sessionId,
        'main',
        'experiment_branch',
        {
          forkEntryId: 'm_2',
          ownerRef: 'subagent_explorer',
          tileId: 'tile_side',
        },
      );

      expect(forkReceipt.receiptId).toMatch(/^rcpt-fork-/);
      expect(forkReceipt.sessionId).toBe(sessionId);
      expect(forkReceipt.sourceBranchId).toBe('main');
      expect(forkReceipt.ownerRef).toBe('subagent_explorer');
      expect(forkReceipt.tileId).toBe('tile_side');

      // Verify forked branch contains entries up to m_2 with new ownerRef and tileId
      const forkedTranscript = await store.loadTranscript(sessionId, forkReceipt.newBranchId);
      expect(forkedTranscript).toHaveLength(2);
      expect(forkedTranscript[0].content).toBe('Content 1');
      expect(forkedTranscript[0].ownerRef).toBe('subagent_explorer');
      expect(forkedTranscript[0].tileId).toBe('tile_side');
      expect(forkedTranscript[1].content).toBe('Content 2');

      // Verify branch registry lists the new branch
      const branches = await store.listBranches(sessionId);
      expect(branches).toHaveLength(1);
      expect(branches[0].name).toBe('experiment_branch');
      expect(branches[0].baseBranchId).toBe('main');
      expect(branches[0].forkEntryId).toBe('m_2');
    });

    it('rewinds a branch to an entry, pruning downstream entries and returning receipt', async () => {
      await store.initialize();
      const sessionId = 'ses_rewind_test';

      for (let i = 1; i <= 4; i++) {
        await store.appendTranscriptEntry({
          entryId: `e_${i}`,
          sessionId,
          branchId: 'main',
          ownerRef: 'operator',
          tileId: 'tile_1',
          role: 'user',
          content: `Step ${i}`,
          createdAt: `2026-09-17T02:0${i}:00.000Z`,
        });
      }

      expect(await store.loadTranscript(sessionId, 'main')).toHaveLength(4);

      // Rewind to e_2
      const rewindReceipt = await store.rewindBranch(
        sessionId,
        'main',
        'e_2',
        {
          ownerRef: 'operator',
          tileId: 'tile_1',
        },
      );

      expect(rewindReceipt.receiptId).toMatch(/^rcpt-rewind-/);
      expect(rewindReceipt.rewindToEntryId).toBe('e_2');
      expect(rewindReceipt.entriesPruned).toBe(2);

      const afterRewind = await store.loadTranscript(sessionId, 'main');
      expect(afterRewind).toHaveLength(2);
      expect(afterRewind.map((e) => e.entryId)).toEqual(['e_1', 'e_2']);
    });
  });
});
