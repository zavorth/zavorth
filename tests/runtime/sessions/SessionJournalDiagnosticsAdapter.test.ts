import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { SessionEventJournal } from '../../../src/domain/execution/infrastructure/sessions/SessionEventJournal.js';
import { SessionEventLogMirror } from '../../../src/domain/execution/infrastructure/sessions/SessionEventLogMirror.js';
import { SessionJournalProjection } from '../../../src/domain/execution/infrastructure/sessions/SessionJournalProjection.js';
import { SessionJournalDiagnosticsAdapter } from '../../../src/domain/execution/infrastructure/sessions/SessionJournalDiagnosticsAdapter.js';

/**
 * The operator view of the session history: the health of the mirroring path
 * and the spend the journal recorded. Diagnostics never throw — an unreadable
 * journal degrades the report instead of failing it.
 */
describe('SessionJournalDiagnosticsAdapter', () => {
  let dir: string;
  let journal: SessionEventJournal;
  let mirror: SessionEventLogMirror;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-session-diagnostics-'));
    journal = new SessionEventJournal({ dbPath: path.join(dir, 'events.db') });
    mirror = new SessionEventLogMirror(journal, new SessionJournalProjection(journal));
  });

  afterEach(() => {
    mirror.detach();
    journal.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('reports the spend recorded in the journal', () => {
    journal.append('ses_diag_spend', { kind: 'session.created', title: 'Spend', directory: '/tmp', model: 'test' });
    journal.append('ses_diag_spend', {
      kind: 'tokens.recorded',
      inputTokens: 120,
      outputTokens: 45,
      cacheReadTokens: 10,
    });
    journal.append('ses_diag_other', {
      kind: 'tokens.recorded',
      inputTokens: 5,
      outputTokens: 2,
      costUsd: 0.25,
    });

    const diagnostics = new SessionJournalDiagnosticsAdapter(mirror, journal).describeSessionHealth();

    expect(diagnostics.spend).not.toBeNull();
    expect(diagnostics.spend?.sessions).toBe(2);
    expect(diagnostics.spend?.turns).toBe(2);
    expect(diagnostics.spend?.inputTokens).toBe(125);
    expect(diagnostics.spend?.outputTokens).toBe(47);
    expect(diagnostics.spend?.cacheReadTokens).toBe(10);
    expect(diagnostics.spend?.costUsd).toBeCloseTo(0.25, 6);
  });

  it('counts a turn without a price as unpriced instead of free', () => {
    journal.append('ses_diag_unpriced', {
      kind: 'tokens.recorded',
      inputTokens: 30,
      outputTokens: 12,
    });

    const diagnostics = new SessionJournalDiagnosticsAdapter(mirror, journal).describeSessionHealth();

    expect(diagnostics.spend?.unpricedTurns).toBe(1);
    expect(diagnostics.spend?.costUsd).toBe(0);
  });

  it('reports no spend when the journal has no recorded turn', () => {
    const diagnostics = new SessionJournalDiagnosticsAdapter(mirror, journal).describeSessionHealth();

    expect(diagnostics.spend?.turns).toBe(0);
    expect(diagnostics.spend?.unpricedTurns).toBe(0);
  });

  it('reports the mirror health', () => {
    const diagnostics = new SessionJournalDiagnosticsAdapter(mirror, journal).describeSessionHealth();

    expect(diagnostics.mirror.status).toBe('ok');
    expect(diagnostics.mirror.lastError).toBeNull();
    expect(diagnostics.mirror.recoveredAppends).toBe(0);
  });

  it('degrades the report instead of failing when the journal cannot be read', () => {
    const brokenJournal = {
      readSpendTotals: () => {
        throw new Error('journal unavailable');
      },
    } as unknown as SessionEventJournal;

    const diagnostics = new SessionJournalDiagnosticsAdapter(mirror, brokenJournal).describeSessionHealth();

    expect(diagnostics.spend).toBeNull();
    expect(diagnostics.mirror.status).toBe('ok');
  });
});
