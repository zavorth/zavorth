import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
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

  it('keeps the checkpoint in step with the event log', () => {
    appendHistory('ses_checkpoint_verified');

    expect(journal.verifyCheckpoint('ses_checkpoint_verified')).toEqual({ ok: true, differences: [] });
  });

  it('rebuilds a missing checkpoint from the event log', () => {
    appendHistory('ses_checkpoint_rebuilt');

    const Database = require('better-sqlite3');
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

    const Database = require('better-sqlite3');
    const db = new Database(dbPath);
    db.prepare('DELETE FROM session_event WHERE session_id = ? AND kind = ?').run(
      'ses_checkpoint_diverged',
      'message.appended',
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

  it('rebuilds the checkpoint of a session that predates it', () => {
    appendHistory('ses_checkpoint_legacy');

    // Simulate a journal written before the checkpoint existed.
    const Database = require('better-sqlite3');
    const db = new Database(dbPath);
    db.prepare('DELETE FROM session_checkpoint').run();
    db.close();

    const totals = journal.readTokenTotalsBySession();
    const legacy = totals.find((entry) => entry.sessionId === 'ses_checkpoint_legacy');

    expect(legacy?.turns).toBe(2);
    expect(legacy?.inputTokens).toBe(130);
  });
});
