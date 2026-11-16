import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { SessionEventJournal } from '../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';
import { SessionJournalProjection } from '../../../src/domain/execution/infrastructure/sessions/SessionJournalProjection.js';

describe('SessionJournalProjection', () => {
  let directory: string;
  let journal: SessionEventJournal;
  let projection: SessionJournalProjection;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-session-projection-'));
    journal = new SessionEventJournal({ dbPath: path.join(directory, 'events.db') });
    projection = new SessionJournalProjection(journal);
  });

  afterEach(() => {
    journal.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('materializes token spend and marks a partial total when a turn is unpriced', () => {
    journal.append('ses_partial_cost', {
      kind: 'tokens.recorded',
      inputTokens: 100,
      outputTokens: 20,
      costUsd: 0.25,
    });
    journal.append('ses_partial_cost', {
      kind: 'tokens.recorded',
      inputTokens: 50,
      outputTokens: 10,
    });

    const usage = projection.projectUsage('ses_partial_cost');

    expect(usage).toMatchObject({
      sessionId: 'ses_partial_cost',
      turns: 2,
      inputTokens: 150,
      outputTokens: 30,
      costUsd: 0.25,
      unpricedTurns: 1,
      costStatus: 'partial',
    });
  });

  it('projects reasoning tokens instead of hardcoding them to zero', () => {
    journal.append('ses_reasoning_projection', {
      kind: 'tokens.recorded',
      inputTokens: 100,
      outputTokens: 20,
      reasoningTokens: 15,
      cacheReadTokens: 5,
    });

    const usage = projection.projectUsage('ses_reasoning_projection');
    const projected = projection.projectSession('ses_reasoning_projection');

    expect(usage.reasoningTokens).toBe(15);
    expect(projected?.tokens).toMatchObject({
      input: 100,
      output: 20,
      reasoning: 15,
      cache_read: 5,
      cache_write: 0,
    });
  });

  it('projects the journal spend onto a session record without inventing free cost', () => {
    journal.append('ses_record_projection', {
      kind: 'tokens.recorded',
      inputTokens: 100,
      outputTokens: 20,
    });

    const projectionResult = projection.projectSession('ses_record_projection');

    expect(projectionResult).toMatchObject({
      sessionId: 'ses_record_projection',
      cost: 0,
      unpricedTurns: 1,
      costStatus: 'partial',
    });
  });
});
