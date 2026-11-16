import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { SessionPersistenceService, type StoredSession } from '../../../src/shared/infrastructure/storage/SessionPersistenceService.js';
import { SessionTimelineNavigatorService } from '../../../src/domain/execution/infrastructure/sessions/SessionTimelineNavigatorService.js';
import { SessionEventJournal } from '../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';
import { SessionJournalProjection } from '../../../src/domain/execution/infrastructure/sessions/SessionJournalProjection.js';
import { SessionForkService } from '../../../src/domain/execution/infrastructure/sessions/SessionForkService.js';
import { bindSessionForkRuntime } from '../../../src/shared/infrastructure/storage/SessionForkRuntime.js';

describe('SessionTimelineNavigatorService', () => {
  let navigator: SessionTimelineNavigatorService;
  let journalDir: string;
  let journal: SessionEventJournal;
  const testSessionId = 'ses_test_timeline_123';

  beforeEach(() => {
    journalDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-navigator-'));
    journal = new SessionEventJournal({ dbPath: path.join(journalDir, 'events.db') });
    const projection = new SessionJournalProjection(journal);
    const forkService = new SessionForkService(journal, projection);
    bindSessionForkRuntime(forkService);
    navigator = new SessionTimelineNavigatorService();

    const session: StoredSession = {
      id: testSessionId,
      title: 'Feature Implementation Session',
      directory: '/workspace',
      model: 'test-model',
      variant: 'medium',
      cost: 0,
      costStatus: 'complete',
      unpricedTurns: 0,
      tokens: { input: 0, output: 0, reasoning: 0, cache_read: 0, cache_write: 0 },
      todos: [],
      messagesCount: 4,
      timeCreated: new Date(Date.now() - 10000).toISOString(),
      timeUpdated: new Date().toISOString(),
      createdAt: Date.now() - 10000,
      updatedAt: Date.now(),
      messages: [
        { id: 'm1', role: 'user', content: 'Implement user auth API', timestamp: new Date(Date.now() - 9000).toISOString() },
        { id: 'm2', role: 'assistant', content: 'Planning authentication flow with JWT.', timestamp: new Date(Date.now() - 8000).toISOString() },
        { id: 'm3', role: 'user', content: 'Add bcrypt hashing as well', timestamp: new Date(Date.now() - 7000).toISOString() },
        { id: 'm4', role: 'assistant', content: 'Implementing bcrypt hashing service.', timestamp: new Date(Date.now() - 6000).toISOString() },
      ],
    };

    SessionPersistenceService.saveSession(session);
  });

  afterEach(() => {
    SessionPersistenceService.deleteSession(testSessionId);
    bindSessionForkRuntime(null);
    journal.close();
    fs.rmSync(journalDir, { recursive: true, force: true });
  });

  it('retrieves structured timeline of turns with preview and message roles', () => {
    const timeline = navigator.getTimeline(testSessionId);

    expect(timeline).not.toBeNull();
    expect(timeline?.totalTurns).toBe(4);
    expect(timeline?.turns[0].role).toBe('user');
    expect(timeline?.turns[0].preview).toContain('Implement user auth API');
    expect(timeline?.turns[1].role).toBe('assistant');
  });

  it('forks a session strictly up to a specified historical turn index', () => {
    const result = navigator.forkFromTurn(testSessionId, 2, 'Auth Plan Fork');

    expect(result.success).toBe(true);
    expect(result.retainedTurns).toBe(2);
    expect(result.newTitle).toBe('Auth Plan Fork');
    expect(result.parentSessionId).toBe(testSessionId);

    const forkedSession = SessionPersistenceService.getSession(result.newSessionId);
    expect(forkedSession).toBeDefined();
    expect(forkedSession?.messages).toHaveLength(2);
    expect(forkedSession?.messages?.[1]?.content).toBe('Planning authentication flow with JWT.');

    // Cleanup
    SessionPersistenceService.deleteSession(result.newSessionId);
  });

  it('records the branch lineage in the session journal', () => {
    const result = navigator.forkFromTurn(testSessionId, 2, 'Journaled Fork');
    expect(result.success).toBe(true);

    const branchReplay = journal.replay(result.newSessionId);
    expect(branchReplay.integrity).toBe('ok');
    expect(branchReplay.events[branchReplay.events.length - 1].payload).toMatchObject({
      kind: 'session.forked',
      parentSessionId: testSessionId,
      forkPointTurnIndex: 2,
    });

    SessionPersistenceService.deleteSession(result.newSessionId);
  });

  it('uses the process-wide bound fork owner', () => {
    const unboundNavigator = new SessionTimelineNavigatorService();
    const result = unboundNavigator.forkFromTurn(testSessionId, 2);

    expect(result.success).toBe(true);
    expect(result.retainedTurns).toBe(2);
    SessionPersistenceService.deleteSession(result.newSessionId);
  });

  it('formats timeline clearly for CLI rendering', () => {
    const timeline = navigator.getTimeline(testSessionId);
    expect(timeline).not.toBeNull();

    const formatted = navigator.formatTimelineForCli(timeline!);
    expect(formatted).toContain('=== Session Timeline: Feature Implementation Session');
    expect(formatted).toContain('#1');
    expect(formatted).toContain('[USER]');
    expect(formatted).toContain('#2');
    expect(formatted).toContain('[ASSISTANT]');
  });

  describe('retryFromTurn (non-destructive rewind by fork)', () => {
    let forkedSessionIds: string[];

    beforeEach(() => {
      forkedSessionIds = [];
    });

    afterEach(() => {
      for (const id of forkedSessionIds) {
        SessionPersistenceService.deleteSession(id);
      }
    });

    const track = (result: { success: boolean; newSessionId: string }) => {
      expect(result.success).toBe(true);
      forkedSessionIds.push(result.newSessionId);
    };

    it('retries the nearest user turn at or before the given index and preserves the original session', () => {
      const result = navigator.retryFromTurn(testSessionId, 4);
      track(result);

      expect(result.retriedTurnIndex).toBe(3);
      expect(result.userText).toBe('Add bcrypt hashing as well');
      expect(result.retainedTurns).toBe(2);
      expect(result.parentSessionId).toBe(testSessionId);

      const forked = SessionPersistenceService.getSession(result.newSessionId);
      expect(forked?.messages).toHaveLength(2);
      expect(forked?.messages?.[0]?.content).toBe('Implement user auth API');

      // The original session is never truncated.
      const original = SessionPersistenceService.getSession(testSessionId);
      expect(original?.messages).toHaveLength(4);
    });

    it('retries directly when the given index is a user turn', () => {
      const result = navigator.retryFromTurn(testSessionId, 3);
      track(result);

      expect(result.retriedTurnIndex).toBe(3);
      expect(result.userText).toBe('Add bcrypt hashing as well');
    });

    it('retries the first user turn from a fresh empty-context fork', () => {
      const result = navigator.retryFromTurn(testSessionId, 2);
      track(result);

      expect(result.retriedTurnIndex).toBe(1);
      expect(result.userText).toBe('Implement user auth API');
      expect(result.retainedTurns).toBe(0);

      const forked = SessionPersistenceService.getSession(result.newSessionId);
      expect(forked?.messages).toHaveLength(0);
    });

    it('rejects out-of-bounds and unknown sessions honestly', () => {
      const outOfBounds = navigator.retryFromTurn(testSessionId, 0);
      expect(outOfBounds.success).toBe(false);
      expect(outOfBounds.error).toContain('out of bounds');

      const missing = navigator.retryFromTurn('ses_does_not_exist', 1);
      expect(missing.success).toBe(false);
      expect(missing.error).toContain('not found');
    });

    it('rejects retries when no user turn exists at or before the index', () => {
      const assistantOnly: StoredSession = {
        id: 'ses_test_assistant_only',
        title: 'Assistant Only',
        directory: '/workspace',
        model: 'test-model',
        variant: 'medium',
        cost: 0,
        costStatus: 'complete',
        unpricedTurns: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache_read: 0, cache_write: 0 },
        messagesCount: 1,
        createdAt: Date.now() - 1000,
        updatedAt: Date.now(),
        timeCreated: new Date(Date.now() - 1000).toISOString(),
        timeUpdated: new Date().toISOString(),
        messages: [
          { id: 'a1', role: 'assistant', content: 'I did everything already.', timestamp: new Date().toISOString() },
        ],
        todos: [],
      };
      SessionPersistenceService.saveSession(assistantOnly);
      try {
        const result = navigator.retryFromTurn('ses_test_assistant_only', 1);
        expect(result.success).toBe(false);
        expect(result.error).toContain('No user turn');
      } finally {
        SessionPersistenceService.deleteSession('ses_test_assistant_only');
      }
    });
  });
});
