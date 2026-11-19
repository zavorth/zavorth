import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import Database from 'better-sqlite3';
import { SessionEventJournal } from '../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';

/**
 * The journal keeps a materialized checkpoint (the ready state) next to the
 * event log. It is written in the same transaction as the event it describes,
 * so it can never describe a history the log does not have.
 */
describe('SessionEventJournal materialized checkpoint', () => {
  let dir: string;
  let dbPath: string;
  let journal: SessionEventJournal;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-journal-checkpoint-'));
    dbPath = path.join(dir, 'events.db');
    journal = new SessionEventJournal({ dbPath });
  });

  afterEach(() => {
    journal.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function appendHistory(sessionId: string): void {
    journal.append(sessionId, { kind: 'session.created', title: 'Checkpoint', directory: '/tmp', model: 'test' });
    journal.append(sessionId, { kind: 'message.appended', turnIndex: 0, role: 'user', content: 'one' });
    journal.append(sessionId, { kind: 'message.appended', turnIndex: 1, role: 'assistant', content: 'two' });
    journal.append(sessionId, { kind: 'tokens.recorded', inputTokens: 120, outputTokens: 45 });
    journal.append(sessionId, { kind: 'tokens.recorded', inputTokens: 10, outputTokens: 5, costUsd: 0.5 });
  }

  it('materializes the state of a session while its events are appended', () => {
    appendHistory('ses_checkpoint_state');

    const state = journal.readState('ses_checkpoint_state');

    expect(state.exists).toBe(true);
    expect(state.lastSeq).toBe(5);
    expect(state.messageCount).toBe(2);
    expect(state.highestTurnIndex).toBe(1);
    expect(state.hasCreatedEvent).toBe(true);
    expect(state.tokenTotals.turns).toBe(2);
    expect(state.tokenTotals.inputTokens).toBe(130);
    expect(state.tokenTotals.outputTokens).toBe(50);
    expect(state.tokenTotals.costUsd).toBeCloseTo(0.5, 6);
    expect(state.tokenTotals.unpricedTurns).toBe(1);
    expect(state.tokenTotals.lastTurnAt).not.toBeNull();
    expect(state.timeCreated).not.toBeNull();
    expect(state.timeUpdated).not.toBeNull();
  });

  it('materializes reasoning tokens independently of input and output tokens', () => {
    journal.append('ses_checkpoint_reasoning', {
      kind: 'tokens.recorded',
      inputTokens: 120,
      outputTokens: 45,
      reasoningTokens: 30,
    });

    const state = journal.readState('ses_checkpoint_reasoning');
    expect(state.tokenTotals.inputTokens).toBe(120);
    expect(state.tokenTotals.outputTokens).toBe(45);
    expect(state.tokenTotals.reasoningTokens).toBe(30);
    expect(journal.readTokenTotalsBySession()[0]?.reasoningTokens).toBe(30);
    expect(journal.readSpendTotals().reasoningTokens).toBe(30);
  });

  it('keeps the checkpoint in step with the event log', () => {
    appendHistory('ses_checkpoint_verified');

    expect(journal.verifyCheckpoint('ses_checkpoint_verified')).toEqual({ ok: true, differences: [] });
  });

  it('rebuilds a missing checkpoint from the event log', () => {
    appendHistory('ses_checkpoint_rebuilt');


    const db = new Database(dbPath);
    db.prepare('DELETE FROM session_checkpoint WHERE session_id = ?').run('ses_checkpoint_rebuilt');
    db.close();

    const state = journal.readState('ses_checkpoint_rebuilt');

    expect(state.messageCount).toBe(2);
    expect(state.tokenTotals.turns).toBe(2);
    expect(journal.verifyCheckpoint('ses_checkpoint_rebuilt').ok).toBe(true);
  });

  it('detects a checkpoint that no longer describes the log', () => {
    appendHistory('ses_checkpoint_diverged');


    const db = new Database(dbPath);
    db.prepare('UPDATE session_checkpoint SET message_count = ? WHERE session_id = ?').run(
      99,
      'ses_checkpoint_diverged',
    );
    db.close();

    const verification = journal.verifyCheckpoint('ses_checkpoint_diverged');

    expect(verification.ok).toBe(false);
    expect(verification.differences.join(' ')).toContain('messageCount');
  });

  it('materializes the state of a forked branch', () => {
    appendHistory('ses_checkpoint_parent');

    const fork = journal.forkByPrefix('ses_checkpoint_parent', 1, {
      newSessionId: 'ses_checkpoint_branch',
      title: 'Branch',
    });
    expect(fork.ok).toBe(true);

    const branchState = journal.readState('ses_checkpoint_branch');
    expect(branchState.exists).toBe(true);
    expect(branchState.messageCount).toBe(1);
    expect(branchState.hasForkedEvent).toBe(true);
    expect(branchState.forkParentSessionId).toBe('ses_checkpoint_parent');
    expect(branchState.forkPointTurnIndex).toBe(1);
    expect(branchState.tokenTotals.turns).toBe(0);
    expect(journal.verifyCheckpoint('ses_checkpoint_branch').ok).toBe(true);
  });

  it('reports the token totals of every session that recorded a turn', () => {
    appendHistory('ses_checkpoint_tokens_a');
    journal.append('ses_checkpoint_tokens_b', {
      kind: 'tokens.recorded',
      inputTokens: 7,
      outputTokens: 3,
    });

    const totals = journal.readTokenTotalsBySession();

    expect(totals.map((entry) => entry.sessionId).sort()).toEqual([
      'ses_checkpoint_tokens_a',
      'ses_checkpoint_tokens_b',
    ]);
    const first = totals.find((entry) => entry.sessionId === 'ses_checkpoint_tokens_a');
    expect(first?.turns).toBe(2);
    expect(first?.inputTokens).toBe(130);
    expect(first?.unpricedTurns).toBe(1);
  });

  it('detects inconsistent materialized recovery totals', () => {
    journal.append('ses_recovery_integrity', {
      kind: 'session.created',
      title: 'Recovery',
      directory: '/tmp',
      model: 'test',
    });


    const db = new Database(dbPath);
    db.prepare("UPDATE session_event SET hash = 'tampered' WHERE session_id = ? AND seq = 1").run(
      'ses_recovery_integrity',
    );
    db.close();

    const result = journal.writeSpend(
      'ses_recovery_integrity',
      {
        kind: 'tokens.recorded',
        inputTokens: 12,
        outputTokens: 4,
        costUsd: 0.25,
      },
      { spendId: 'ses_recovery_integrity:request-1' },
    );
    expect(result.status).toBe('pending');

    const recoveryDb = new Database(dbPath);
    recoveryDb.prepare(
      'UPDATE session_spend_recovery SET token_input = ? WHERE spend_id = ?',
    ).run(999, 'ses_recovery_integrity:request-1');
    recoveryDb.close();

    expect(() => journal.readPendingSpendTotals('ses_recovery_integrity')).toThrow(
      'inconsistent materialized totals',
    );
  });

  it('migrates an existing checkpoint to carry reasoning tokens without recreating it', () => {
    journal.close();
    fs.rmSync(dbPath, { force: true });


    const db = new Database(dbPath);
    db.exec(`
      CREATE TABLE session_checkpoint (
        session_id TEXT PRIMARY KEY,
        last_seq INTEGER NOT NULL,
        last_hash TEXT NOT NULL,
        last_event_kind TEXT,
        has_created INTEGER NOT NULL,
        has_forked INTEGER NOT NULL,
        fork_parent_session_id TEXT,
        fork_point_turn_index INTEGER,
        title TEXT,
        directory TEXT,
        model TEXT,
        message_count INTEGER NOT NULL,
        highest_turn_index INTEGER NOT NULL,
        token_turns INTEGER NOT NULL,
        token_input INTEGER NOT NULL,
        token_output INTEGER NOT NULL,
        token_cache_read INTEGER NOT NULL,
        token_cache_write INTEGER NOT NULL,
        token_cost_usd REAL NOT NULL,
        token_unpriced_turns INTEGER NOT NULL,
        last_turn_at TEXT,
        time_created TEXT,
        time_updated TEXT
      );
    `);
    db.prepare(
      `INSERT INTO session_checkpoint (
         session_id, last_seq, last_hash, last_event_kind, has_created, has_forked,
         fork_parent_session_id, fork_point_turn_index, title, directory, model,
         message_count, highest_turn_index, token_turns, token_input, token_output,
         token_cache_read, token_cache_write, token_cost_usd, token_unpriced_turns,
         last_turn_at, time_created, time_updated
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'ses_legacy_reasoning',
      4,
      'legacy-hash',
      'tokens.recorded',
      1,
      0,
      null,
      null,
      'Legacy',
      '/tmp',
      'test',
      0,
      -1,
      1,
      80,
      20,
      0,
      0,
      0,
      1,
      '2026-11-14T00:00:00.000Z',
      '2026-11-14T00:00:00.000Z',
      '2026-11-14T00:00:00.000Z',
    );
    db.close();

    const migrated = new SessionEventJournal({ dbPath });
    try {
      const state = migrated.readState('ses_legacy_reasoning');
      expect(state.tokenTotals.inputTokens).toBe(80);
      expect(state.tokenTotals.reasoningTokens).toBe(0);

      const migrationDb = new Database(dbPath);
      const columns = migrationDb.prepare('PRAGMA table_info(session_checkpoint)').all() as Array<{
        name: string;
      }>;
      const rowCount = migrationDb.prepare('SELECT COUNT(*) AS count FROM session_checkpoint').get() as {
        count: number;
      };
      migrationDb.close();
      expect(columns.some((column) => column.name === 'token_reasoning')).toBe(true);
      expect(rowCount.count).toBe(1);
    } finally {
      migrated.close();
    }
  });

  it('aggregates spend from checkpoint rows instead of event payload JSON', () => {
    appendHistory('ses_checkpoint_aggregate');
    journal.append('ses_checkpoint_aggregate', {
      kind: 'tokens.recorded',
      inputTokens: 7,
      outputTokens: 3,
      reasoningTokens: 2,
      costUsd: 0.25,
    });


    const db = new Database(dbPath);
    db.prepare("UPDATE session_event SET payload_json = 'not-json' WHERE session_id = ? AND kind = ?").run(
      'ses_checkpoint_aggregate',
      'tokens.recorded',
    );
    db.close();

    const spend = journal.readSpendTotals();
    expect(spend.turns).toBe(3);
    expect(spend.inputTokens).toBe(137);
    expect(spend.outputTokens).toBe(53);
    expect(spend.reasoningTokens).toBe(2);
    expect(spend.costUsd).toBeCloseTo(0.75, 6);
  });

  it('rebuilds the checkpoint of a session that predates it', () => {
    appendHistory('ses_checkpoint_legacy');

    // Simulate a journal written before the checkpoint existed.

    const db = new Database(dbPath);
    db.prepare('DELETE FROM session_checkpoint').run();
    db.close();

    const totals = journal.readTokenTotalsBySession();
    const legacy = totals.find((entry) => entry.sessionId === 'ses_checkpoint_legacy');

    expect(legacy?.turns).toBe(2);
    expect(legacy?.inputTokens).toBe(130);
  });
});
