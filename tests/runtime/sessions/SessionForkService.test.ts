import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import Database from 'better-sqlite3';
import { SessionEventJournal } from '../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';
import { SessionJournalProjection } from '../../../src/domain/execution/infrastructure/sessions/SessionJournalProjection.js';
import { SessionForkService } from '../../../src/domain/execution/infrastructure/sessions/SessionForkService.js';
import { SessionEventLogMirror } from '../../../src/domain/execution/infrastructure/sessions/SessionEventLogMirror.js';
import {
  SessionPersistenceService,
  type SessionRecord,
} from '../../../src/shared/infrastructure/storage/SessionPersistenceService.js';

function createTempJournalPath(): { dir: string; dbPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-fork-'));
  return { dir, dbPath: path.join(dir, 'events.db') };
}

function sessionWithMessages(sessionId: string, title: string, contents: string[]): SessionRecord {
  return {
    id: sessionId,
    parentId: null,
    title,
    directory: '/workspace',
    model: 'test-model',
    variant: 'medium',
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache_read: 0, cache_write: 0 },
    todos: [],
    messagesCount: contents.length,
    messages: contents.map((content, index) => ({
      role: index % 2 === 0 ? 'user' : 'assistant',
      content,
      timestamp: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    })),
    timeCreated: new Date().toISOString(),
    timeUpdated: new Date().toISOString(),
  };
}

describe('SessionForkService', () => {
  let dir: string;
  let dbPath: string;
  let journal: SessionEventJournal;
  let projection: SessionJournalProjection;
  let service: SessionForkService;
  const createdSessionIds: string[] = [];

  beforeEach(() => {
    ({ dir, dbPath } = createTempJournalPath());
    journal = new SessionEventJournal({ dbPath });
    projection = new SessionJournalProjection(journal);
    service = new SessionForkService(journal, projection);
  });

  afterEach(() => {
    for (const sessionId of createdSessionIds.splice(0)) {
      SessionPersistenceService.deleteSession(sessionId);
    }
    journal.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function createSession(sessionId: string, title: string, contents: string[]): SessionRecord {
    createdSessionIds.push(sessionId);
    const record = sessionWithMessages(sessionId, title, contents);
    SessionPersistenceService.saveSession(record);
    return record;
  }

  it('branches at a turn: the journal owns the cut and the lineage', () => {
    const parent = createSession('ses_fork_parent', 'Parent session', ['one', 'two', 'three', 'four']);

    const outcome = service.forkFromTurn(parent.id, 2, { title: 'Branch session', surface: 'cli' });

    expect(outcome.ok).toBe(true);
    expect(outcome.retainedTurns).toBe(2);
    expect(outcome.title).toBe('Branch session');
    expect(outcome.parentSessionId).toBe(parent.id);
    expect(outcome.surface).toBe('cli');
    expect(outcome.forkedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    createdSessionIds.push(outcome.newSessionId);

    const branchReplay = journal.replay(outcome.newSessionId);
    expect(branchReplay.integrity).toBe('ok');
    expect(branchReplay.events.map((event) => event.payload.kind)).toEqual([
      'session.created',
      'message.appended',
      'message.appended',
      'session.forked',
    ]);
    expect(branchReplay.events[0].payload).toMatchObject({ kind: 'session.created', title: 'Branch session' });
    expect(branchReplay.events[3].payload).toMatchObject({
      kind: 'session.forked',
      parentSessionId: parent.id,
      forkPointTurnIndex: 2,
    });

    const parentReplay = journal.replay(parent.id);
    expect(parentReplay.events).toHaveLength(5);
    expect(parentReplay.events.filter((event) => event.payload.kind === 'message.appended')).toHaveLength(4);
  });

  it('materializes the branch record as the projection of the journal cut', () => {
    const parent = createSession('ses_fork_projection', 'Parent session', ['one', 'two', 'three']);

    const outcome = service.forkFromTurn(parent.id, 2);
    createdSessionIds.push(outcome.newSessionId);

    const branch = SessionPersistenceService.getSession(outcome.newSessionId);
    expect(branch).not.toBeNull();
    expect(branch?.parentId).toBe(parent.id);
    expect(branch?.title).toBe('Parent session (fork @ turn 2)');
    expect(branch?.messages).toHaveLength(2);
    expect(branch?.messages?.[1].content).toBe('two');
    expect(branch?.messagesCount).toBe(2);
    expect(branch?.timeCreated).toBe(outcome.forkedAt);
    expect(branch?.timeUpdated).toBe(outcome.forkedAt);
  });

  it('journals a session that was never mirrored before branching it', () => {
    const parent = createSession('ses_fork_unmirrored', 'Unmirrored', ['one', 'two']);

    expect(journal.replay(parent.id).integrity).toBe('missing');

    const outcome = service.forkFromTurn(parent.id, 1);
    createdSessionIds.push(outcome.newSessionId);

    expect(outcome.ok).toBe(true);
    const parentReplay = journal.replay(parent.id);
    expect(parentReplay.integrity).toBe('ok');
    expect(parentReplay.events.map((event) => event.payload.kind)).toEqual([
      'session.created',
      'message.appended',
      'message.appended',
    ]);
  });

  it('keeps the copied history spend attributed to the parent session', () => {
    const parent = createSession('ses_fork_spend', 'Spend', ['one']);
    const withSpend: SessionRecord = { ...parent, cost: 1.25 };
    SessionPersistenceService.saveSession(withSpend);

    const outcome = service.forkWholeSession(parent.id, { title: 'Spend branch' });
    createdSessionIds.push(outcome.newSessionId);

    const branch = SessionPersistenceService.getSession(outcome.newSessionId);
    expect(branch?.cost).toBe(0);
    expect(branch?.tokens.input).toBe(0);
    expect(SessionPersistenceService.getSession(parent.id)?.cost).toBe(1.25);
  });

  it('branches the whole history when asked for a whole-session branch', () => {
    const parent = createSession('ses_fork_whole', 'Whole session', ['one', 'two']);

    const outcome = service.forkWholeSession(parent.id);
    createdSessionIds.push(outcome.newSessionId);

    expect(outcome.ok).toBe(true);
    expect(outcome.retainedTurns).toBe(2);
    expect(outcome.title).toBe('Branch of Whole session');
    expect(SessionPersistenceService.getSession(outcome.newSessionId)?.messages).toHaveLength(2);
  });

  it('reports a missing parent without writing anything', () => {
    const outcome = service.forkFromTurn('ses_fork_ghost', 1);

    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toBe('not-found');
    expect(outcome.error).toContain('not found');
    expect(journal.replay('ses_fork_ghost').integrity).toBe('missing');
  });

  it('rejects a cut outside the session history', () => {
    const parent = createSession('ses_fork_bounds', 'Bounds', ['one']);

    const outcome = service.forkFromTurn(parent.id, 5);

    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toBe('out-of-bounds');
  });

  it('refuses to branch a corrupt journal', () => {
    const parent = createSession('ses_fork_corrupt', 'Corrupt', ['one', 'two']);
    service.forkFromTurn(parent.id, 1);


    const db = new Database(dbPath);
    db.prepare("UPDATE session_event SET hash = 'tampered' WHERE session_id = ? AND seq = 1").run(parent.id);
    db.close();

    const outcome = service.forkFromTurn(parent.id, 1);
    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toBe('journal-refused');
    expect(outcome.error).toContain('corrupt');
  });

  it('never duplicates events when the mirror and the fork service both sync', () => {
    const mirror = new SessionEventLogMirror(journal, projection);
    mirror.attach();
    try {
      const parent = createSession('ses_fork_idempotent', 'Idempotent', ['one', 'two']);

      const outcome = service.forkFromTurn(parent.id, 2);
      createdSessionIds.push(outcome.newSessionId);

      const parentReplay = journal.replay(parent.id);
      expect(parentReplay.integrity).toBe('ok');
      expect(parentReplay.events).toHaveLength(3);
      expect(parentReplay.events.filter((event) => event.payload.kind === 'message.appended')).toHaveLength(2);
    } finally {
      mirror.detach();
    }
  });

  it('lists the branches of a parent session', () => {
    const parent = createSession('ses_fork_branches', 'Branches', ['one', 'two']);

    const first = service.forkFromTurn(parent.id, 1);
    const second = service.forkFromTurn(parent.id, 2);
    createdSessionIds.push(first.newSessionId, second.newSessionId);

    expect(service.listBranchSessionIds(parent.id).sort()).toEqual([first.newSessionId, second.newSessionId].sort());
  });
});
