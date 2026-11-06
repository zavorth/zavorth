import { SessionPersistenceService, type StoredSession } from '../../../src/shared/infrastructure/storage/SessionPersistenceService.js';
import { globalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.js';
import { initializeBuiltinCommands } from '../../../src/domain/execution/infrastructure/commands/index.js';

const SESSION_ID = 'ses_retry_command_fixture';

function fixtureSession(): StoredSession {
  return {
    id: SESSION_ID,
    title: 'Retry Command Fixture',
    createdAt: Date.now() - 10_000,
    updatedAt: Date.now(),
    messages: [
      { id: 'r1', role: 'user', content: 'Plan the migration', timestamp: Date.now() - 9_000 },
      { id: 'r2', role: 'assistant', content: 'Migration plan drafted.', timestamp: Date.now() - 8_000 },
      { id: 'r3', role: 'user', content: 'Run the dry run first', timestamp: Date.now() - 7_000 },
      { id: 'r4', role: 'assistant', content: 'Dry run finished.', timestamp: Date.now() - 6_000 },
    ],
    todos: [],
  };
}

describe('session.retry universal command (/retry)', () => {
  let forkedIds: string[];

  beforeAll(() => {
    initializeBuiltinCommands();
  });

  beforeEach(() => {
    forkedIds = [];
    SessionPersistenceService.saveSession(fixtureSession());
  });

  afterEach(() => {
    SessionPersistenceService.deleteSession(SESSION_ID);
    for (const id of forkedIds) {
      SessionPersistenceService.deleteSession(id);
    }
  });

  it('retries the latest user turn by default and keeps the original session intact', async () => {
    const result = await globalCommandRegistry.executeByAlias('/retry', {}, { sessionId: SESSION_ID });
    expect(result.success).toBe(true);
    expect(result.message).toContain('fork');
    const data = result.data as { newSessionId: string; retriedTurnIndex: number; userText: string; retainedTurns: number };
    forkedIds.push(data.newSessionId);

    expect(data.retriedTurnIndex).toBe(3);
    expect(data.userText).toBe('Run the dry run first');
    expect(data.retainedTurns).toBe(2);

    const original = SessionPersistenceService.getSession(SESSION_ID);
    expect(original?.messages).toHaveLength(4);

    const forked = SessionPersistenceService.getSession(data.newSessionId);
    expect(forked?.messages).toHaveLength(2);
  });

  it('retries an explicit earlier turn index', async () => {
    const result = await globalCommandRegistry.executeByAlias('/retry', { turnIndex: 1 }, { sessionId: SESSION_ID });
    expect(result.success).toBe(true);
    const data = result.data as { newSessionId: string; retriedTurnIndex: number; userText: string };
    forkedIds.push(data.newSessionId);

    expect(data.retriedTurnIndex).toBe(1);
    expect(data.userText).toBe('Plan the migration');
  });

  it('reports honestly when the session has no turns to retry', async () => {
    SessionPersistenceService.saveSession({
      id: 'ses_retry_empty',
      title: 'Empty',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
      todos: [],
    });
    try {
      const result = await globalCommandRegistry.executeByAlias('/retry', {}, { sessionId: 'ses_retry_empty' });
      expect(result.success).toBe(false);
      expect(result.error).toBe('NOTHING_TO_RETRY');
    } finally {
      SessionPersistenceService.deleteSession('ses_retry_empty');
    }
  });
});
