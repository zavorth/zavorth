import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  SessionEventJournal,
  type SessionEvent,
  type SessionEventPayload,
} from '../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';
import { SessionEventLogMirror } from '../../../src/domain/execution/infrastructure/sessions/SessionEventLogMirror.js';
import { SessionJournalProjection } from '../../../src/domain/execution/infrastructure/sessions/SessionJournalProjection.js';
import {
  SessionPersistenceService,
  type StoredSession,
} from '../../../src/shared/infrastructure/storage/SessionPersistenceService.js';

/** A journal whose next append fails once, simulating a transient disk error. */
class FlakyJournal extends SessionEventJournal {
  public failNextAppend = false;

  public override append(sessionId: string, payload: SessionEventPayload): SessionEvent {
    if (this.failNextAppend) {
      this.failNextAppend = false;
      throw new Error('simulated disk failure');
    }
    return super.append(sessionId, payload);
  }
}

function createTempJournalPath(): { dir: string; dbPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mirror-'));
  return { dir, dbPath: path.join(dir, 'events.db') };
}

function sessionWithMessages(sessionId: string, contents: string[]): StoredSession {
  return {
    id: sessionId,
    title: 'Mirror test',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: contents.map((content, index) => ({
      id: `m${index}`,
      role: index % 2 === 0 ? 'user' : 'assistant',
      content,
      timestamp: Date.now(),
    })),
    todos: [],
  };
}

describe('SessionEventLogMirror', () => {
  let dir: string;
  let dbPath: string;
  let journal: SessionEventJournal;
  let mirror: SessionEventLogMirror;
  let sessionId: string;

  beforeEach(() => {
    ({ dir, dbPath } = createTempJournalPath());
    journal = new SessionEventJournal({ dbPath });
    mirror = new SessionEventLogMirror(journal, new SessionJournalProjection(journal));
    sessionId = `ses_mirror_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  });

  afterEach(() => {
    mirror.detach();
    journal.close();
    SessionPersistenceService.deleteSession(sessionId);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('mirrors saveSession lifecycle into created + message.appended events', () => {
    mirror.attach();
    SessionPersistenceService.saveSession(sessionWithMessages(sessionId, ['first', 'second']));

    const replay = journal.replay(sessionId);
    expect(replay.integrity).toBe('ok');
    expect(replay.events[0].payload).toMatchObject({ kind: 'session.created', title: 'Mirror test' });
    expect(replay.events[1].payload).toMatchObject({ kind: 'message.appended', turnIndex: 0, content: 'first' });
    expect(replay.events[2].payload).toMatchObject({ kind: 'message.appended', turnIndex: 1, content: 'second' });
  });

  it('mirrors new messages from subsequent updates and the close event', () => {
    mirror.attach();
    SessionPersistenceService.saveSession(sessionWithMessages(sessionId, ['first']));
    SessionPersistenceService.saveSession(sessionWithMessages(sessionId, ['first', 'reply']));
    SessionPersistenceService.closeSession(sessionId);

    const replay = journal.replay(sessionId);
    const kinds = replay.events.map((event: SessionEvent) => event.payload.kind);
    expect(kinds).toEqual(['session.created', 'message.appended', 'message.appended', 'session.closed']);
  });

  it('never re-emits events already in the journal (process restart)', () => {
    mirror.attach();
    SessionPersistenceService.saveSession(sessionWithMessages(sessionId, ['first', 'second']));

    // A fresh mirror on the same journal stands in for a restarted process.
    const restartedJournal = new SessionEventJournal({ dbPath });
    const restartedMirror = new SessionEventLogMirror(
      restartedJournal,
      new SessionJournalProjection(restartedJournal),
    );
    restartedMirror.attach();
    try {
      SessionPersistenceService.saveSession(sessionWithMessages(sessionId, ['first', 'second', 'third']));
    } finally {
      restartedMirror.detach();
      restartedJournal.close();
    }

    const replay = journal.replay(sessionId);
    const kinds = replay.events.map((event: SessionEvent) => event.payload.kind);
    expect(kinds).toEqual(['session.created', 'message.appended', 'message.appended', 'message.appended']);
    expect(replay.events[3].payload).toMatchObject({ kind: 'message.appended', turnIndex: 2, content: 'third' });
  });

  it('reports degraded health and recovers the lost event on the next write', () => {
    const flaky = new FlakyJournal({ dbPath });
    const flakyMirror = new SessionEventLogMirror(flaky, new SessionJournalProjection(flaky));
    flakyMirror.attach();
    try {
      SessionPersistenceService.saveSession(sessionWithMessages(sessionId, ['first']));

      flaky.failNextAppend = true;
      SessionPersistenceService.saveSession(sessionWithMessages(sessionId, ['first', 'second']));

      expect(flakyMirror.getHealth().status).toBe('degraded');
      expect(flakyMirror.getHealth().lastError).toContain('simulated disk failure');

      SessionPersistenceService.saveSession(sessionWithMessages(sessionId, ['first', 'second', 'third']));

      expect(flakyMirror.getHealth().status).toBe('ok');
      expect(flakyMirror.getHealth().recoveredAppends).toBe(1);

      const replay = flaky.replay(sessionId);
      const contents = replay.events
        .filter((event: SessionEvent) => event.payload.kind === 'message.appended')
        .map((event: SessionEvent & { payload: { content: string } }) => event.payload.content);
      expect(contents).toEqual(['first', 'second', 'third']);
    } finally {
      flakyMirror.detach();
      flaky.close();
    }
  });

  it('reconcile re-emits events the journal is missing', () => {
    mirror.attach();
    SessionPersistenceService.saveSession(sessionWithMessages(sessionId, ['first']));

    // Drop the message event as if it had never been recorded.
    const Database = require('better-sqlite3');
    const db = new Database(dbPath);
    db.prepare("DELETE FROM session_event WHERE session_id = ? AND kind = 'message.appended'").run(sessionId);
    db.close();

    const recovered = mirror.reconcile(sessionWithMessages(sessionId, ['first']));
    expect(recovered).toBe(1);

    const replay = journal.replay(sessionId);
    const kinds = replay.events.map((event: SessionEvent) => event.payload.kind);
    expect(kinds).toEqual(['session.created', 'message.appended']);
  });
});
