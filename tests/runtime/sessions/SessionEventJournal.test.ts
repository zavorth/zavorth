import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import Database from 'better-sqlite3';
import { SessionEventJournal } from '../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';

function createTempJournalPath(): { dir: string; dbPath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-journal-'));
  return { dir, dbPath: path.join(dir, 'events.db') };
}

function appendMessageTurns(journal: SessionEventJournal, sessionId: string, turnCount: number): void {
  for (let turnIndex = 0; turnIndex < turnCount; turnIndex += 1) {
    journal.append(sessionId, {
      kind: 'message.appended',
      turnIndex,
      role: 'user',
      content: `turn ${turnIndex}`,
    });
  }
}

describe('SessionEventJournal', () => {
  let dir: string;
  let dbPath: string;
  let journal: SessionEventJournal;

  beforeEach(() => {
    ({ dir, dbPath } = createTempJournalPath());
    journal = new SessionEventJournal({ dbPath });
  });

  afterEach(() => {
    journal.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('appends events and replays them with a verified hash chain', () => {
    journal.append('ses_roundtrip', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });
    appendMessageTurns(journal, 'ses_roundtrip', 3);

    const replay = journal.replay('ses_roundtrip');

    expect(replay.integrity).toBe('ok');
    expect(replay.truncated).toBe(false);
    expect(replay.events).toHaveLength(4);
    expect(replay.events[0].payload.kind).toBe('session.created');
    expect(replay.events[3].seq).toBe(4);
    expect(replay.events[3].prevHash).toBe(replay.events[2].hash);
    expect(replay.nextSeq).toBe(5);
  });

  it('replays a session without events as missing', () => {
    const replay = journal.replay('ses_absent');
    expect(replay.integrity).toBe('missing');
    expect(replay.events).toHaveLength(0);
  });

  it('detects tampering: a modified payload fails hash verification', () => {
    journal.append('ses_tamper', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });
    journal.append('ses_tamper', { kind: 'session.closed' });

    // Simulates an attacker with disk access rewriting history.

    const db = new Database(dbPath);
    db.prepare("UPDATE session_event SET payload_json = ? WHERE session_id = ? AND seq = 1").run(
      JSON.stringify({ kind: 'session.created', title: 'forged', directory: '/d', model: 'm' }),
      'ses_tamper',
    );
    db.close();

    const replay = journal.replay('ses_tamper');

    expect(replay.integrity).toBe('broken');
    expect(replay.events).toHaveLength(0);
    expect(replay.error).toContain('fails hash verification');
  });

  it('refuses to append onto a tampered tail instead of building on corrupt history', () => {
    journal.append('ses_broken', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });


    const db = new Database(dbPath);
    db.prepare("UPDATE session_event SET hash = ? WHERE session_id = ? AND seq = 1").run(
      'deadbeef',
      'ses_broken',
    );
    db.close();

    expect(() => journal.append('ses_broken', { kind: 'session.closed' })).toThrow(/broken hash chain/);
  });

  it('rejects invalid session ids at the boundary', () => {
    expect(() => journal.append('../evil', { kind: 'session.closed' })).toThrow(/Invalid session id/);
  });

  it('replays incrementally from a cursor and flags truncation of the anchor', () => {
    journal.append('ses_cursor', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });
    appendMessageTurns(journal, 'ses_cursor', 3);

    const incremental = journal.replay('ses_cursor', { sinceSeq: 2 });
    expect(incremental.integrity).toBe('ok');
    expect(incremental.events).toHaveLength(2);
    expect(incremental.events[0].seq).toBe(3);


    const db = new Database(dbPath);
    db.prepare('DELETE FROM session_event WHERE session_id = ? AND seq = ?').run('ses_cursor', 2);
    db.close();

    const truncated = journal.replay('ses_cursor', { sinceSeq: 2 });
    expect(truncated.integrity).toBe('broken');
    expect(truncated.error).toContain('truncated');
  });

  it('verifies the history behind an incremental replay anchor', () => {
    journal.append('ses_cursor_anchor', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });
    appendMessageTurns(journal, 'ses_cursor_anchor', 3);


    const db = new Database(dbPath);
    db.prepare("UPDATE session_event SET payload_json = ? WHERE session_id = ? AND seq = 1").run(
      JSON.stringify({ kind: 'session.created', title: 'forged', directory: '/d', model: 'm' }),
      'ses_cursor_anchor',
    );
    db.close();

    const replay = journal.replay('ses_cursor_anchor', { sinceSeq: 2 });

    expect(replay.integrity).toBe('broken');
    expect(replay.error).toContain('fails hash verification');
  });

  it('rejects a cursor beyond the journal tail', () => {
    journal.append('ses_cursor_beyond', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });

    const replay = journal.replay('ses_cursor_beyond', { sinceSeq: 99 });

    expect(replay.integrity).toBe('broken');
    expect(replay.error).toContain('truncated');
  });

  it('caps a replay and reports that more events remain', () => {
    journal.append('ses_capped', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });
    appendMessageTurns(journal, 'ses_capped', 5);

    const replay = journal.replay('ses_capped', { maxEvents: 2 });
    expect(replay.truncated).toBe(true);
    expect(replay.events).toHaveLength(2);
    expect(replay.nextSeq).toBe(3);
  });

  it('keeps the chain intact when two journals append to the same session', () => {
    const second = new SessionEventJournal({ dbPath });
    journal.append('ses_shared', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });
    second.append('ses_shared', { kind: 'message.appended', turnIndex: 0, role: 'user', content: 'from other process' });

    const replay = journal.replay('ses_shared');
    expect(replay.integrity).toBe('ok');
    expect(replay.events).toHaveLength(2);
    expect(replay.events[1].prevHash).toBe(replay.events[0].hash);
    second.close();
  });

  it('materializes the journal state without replaying every event', () => {
    journal.append('ses_state', { kind: 'session.created', title: 'T', directory: '/d', model: 'm' });
    appendMessageTurns(journal, 'ses_state', 3);
    journal.append('ses_state', {
      kind: 'tokens.recorded',
      inputTokens: 100,
      outputTokens: 40,
      cacheReadTokens: 10,
      costUsd: 0.25,
    });

    const state = journal.readState('ses_state');
    expect(state.exists).toBe(true);
    expect(state.hasCreatedEvent).toBe(true);
    expect(state.messageCount).toBe(3);
    expect(state.highestTurnIndex).toBe(2);
    expect(state.tokenTotals.inputTokens).toBe(100);
    expect(state.tokenTotals.outputTokens).toBe(40);
    expect(state.tokenTotals.cacheReadTokens).toBe(10);
    expect(state.tokenTotals.costUsd).toBeCloseTo(0.25, 6);
  });

  describe('forkByPrefix', () => {
    const sessionId = 'ses_fork_source';

    beforeEach(() => {
      journal.append(sessionId, { kind: 'session.created', title: 'Source', directory: '/d', model: 'm' });
      appendMessageTurns(journal, sessionId, 5);
    });

    it('copies the prefix and records the lineage event without touching the source', () => {
      const result = journal.forkByPrefix(sessionId, 3);

      expect(result.ok).toBe(true);
      expect(result.copiedEvents).toBe(4);

      const forkReplay = journal.replay(result.newSessionId);
      expect(forkReplay.integrity).toBe('ok');
      expect(forkReplay.events).toHaveLength(5);
      expect(forkReplay.events[0].payload.kind).toBe('session.created');
      expect(forkReplay.events[3].payload).toMatchObject({ kind: 'message.appended', turnIndex: 2 });
      expect(forkReplay.events[4].payload).toMatchObject({
        kind: 'session.forked',
        parentSessionId: sessionId,
        forkPointTurnIndex: 3,
      });

      const sourceReplay = journal.replay(sessionId);
      expect(sourceReplay.events).toHaveLength(6);
    });

    it('streams only the requested prefix so later corruption outside it does not block the fork', () => {
      const replaySpy = jest.spyOn(journal, 'replay');

      const db = new Database(dbPath);
      db.prepare("UPDATE session_event SET hash = 'tampered-later' WHERE session_id = ? AND seq = 5").run(sessionId);
      db.close();

      const result = journal.forkByPrefix(sessionId, 2, { newSessionId: 'ses_fork_prefix' });

      expect(result.ok).toBe(true);
      expect(result.copiedEvents).toBe(3);
      expect(replaySpy).not.toHaveBeenCalled();
      expect(journal.replay('ses_fork_prefix').events.map((event) => event.payload.kind)).toEqual([
        'session.created',
        'message.appended',
        'message.appended',
        'session.forked',
      ]);

      const sourceDb = new Database(dbPath);
      const sourceRows = sourceDb
        .prepare('SELECT COUNT(*) AS count FROM session_event WHERE session_id = ?')
        .get(sessionId) as { count: number };
      sourceDb.close();
      expect(sourceRows.count).toBe(6);
    });

    it('rejects out-of-bounds fork points', () => {
      const result = journal.forkByPrefix(sessionId, 9);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('out of bounds');
    });

    it('rejects forking a session whose journal is corrupt', () => {

      const db = new Database(dbPath);
      db.prepare("UPDATE session_event SET hash = 'tampered' WHERE session_id = ? AND seq = 2").run(sessionId);
      db.close();

      const result = journal.forkByPrefix(sessionId, 2);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('corrupt');
    });

    it('rejects forking a session without a journal', () => {
      const result = journal.forkByPrefix('ses_never_logged', 0);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('No event journal exists');
    });

    it('lists child sessions of a parent', () => {
      const fork = journal.forkByPrefix(sessionId, 2);
      expect(journal.listChildSessionIds(sessionId)).toEqual([fork.newSessionId]);
      expect(journal.listChildSessionIds('ses_other')).toEqual([]);
    });
  });

  it('lists session ids that own events', () => {
    journal.append('ses_list_a', { kind: 'session.created', title: 'A', directory: '/d', model: 'm' });
    journal.append('ses_list_b', { kind: 'session.created', title: 'B', directory: '/d', model: 'm' });

    const ids = journal.listSessionIdsWithEvents();
    expect(ids.sort()).toEqual(['ses_list_a', 'ses_list_b']);
  });
});
