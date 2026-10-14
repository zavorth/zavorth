import fs from 'fs';
import path from 'path';
import { logger } from '../../../../../src/logger.js';
import {
  SelfModificationJournal,
  type SelfmodJournalEntry,
} from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationJournal';

function buildEntry(overrides: Partial<SelfmodJournalEntry> = {}): SelfmodJournalEntry {
  return {
    eventId: 'evt-1',
    ts: new Date().toISOString(),
    operation: 'preview',
    success: true,
    previewId: 'preview-1',
    changeId: undefined,
    traceId: 'trace-1',
    runId: 'run-1',
    sessionId: null,
    approvalId: null,
    requestedBy: '42',
    surface: 'telegram',
    relativePaths: ['src/sample.ts'],
    ...overrides,
  };
}

function readJournalLines(journalDir: string): string[] {
  return fs
    .readdirSync(journalDir)
    .filter((name) => /^journal-\d{4}-\d{2}-\d{2}\.jsonl$/.test(name))
    .sort()
    .flatMap((name) => fs.readFileSync(path.join(journalDir, name), 'utf8').split('\n'))
    .filter((line) => line.trim().length > 0);
}

describe('SelfModificationJournal', () => {
  const baseDir = path.join(__dirname, 'tmp', 'selfmod-journal-unit');

  afterEach(() => {
    jest.restoreAllMocks();
    try {
      fs.rmSync(baseDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  });

  it('creates the journal directory recursively and appends a valid JSONL line', () => {
    const journalDir = path.join(baseDir, 'nested', 'deeply', 'selfmod-journal');
    const journal = new SelfModificationJournal({ journalDir });
    const entry = buildEntry();

    const result = journal.record(entry);

    expect(result.ok).toBe(true);
    expect(fs.existsSync(journalDir)).toBe(true);
    const files = fs.readdirSync(journalDir).filter((name) => name.endsWith('.jsonl'));
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^journal-\d{4}-\d{2}-\d{2}\.jsonl$/);
    const lines = readJournalLines(journalDir);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]) as SelfmodJournalEntry).toEqual(entry);
  });

  it('appends entries in order and rotates one file per day', () => {
    const journalDir = path.join(baseDir, 'daily');
    const dayOne = new Date('2026-10-03T12:00:00.000Z');
    const dayTwo = new Date('2026-10-04T12:00:00.000Z');
    let clock = dayOne;
    const journal = new SelfModificationJournal({ journalDir, now: () => clock });

    expect(journal.record(buildEntry({ eventId: 'evt-1', ts: dayOne.toISOString() })).ok).toBe(true);
    expect(journal.record(buildEntry({ eventId: 'evt-2', ts: dayOne.toISOString() })).ok).toBe(true);
    clock = dayTwo;
    const rotated = journal.record(buildEntry({ eventId: 'evt-3', ts: dayTwo.toISOString() }));

    const files = fs.readdirSync(journalDir).filter((name) => name.endsWith('.jsonl')).sort();
    expect(files).toEqual(['journal-2026-10-03.jsonl', 'journal-2026-10-04.jsonl']);
    expect(rotated.ok).toBe(true);
    if (rotated.ok) {
      expect(path.basename(rotated.filePath)).toBe('journal-2026-10-04.jsonl');
    }

    const entries = readJournalLines(journalDir).map((line) => JSON.parse(line) as SelfmodJournalEntry);
    expect(entries.map((entry) => entry.eventId)).toEqual(['evt-1', 'evt-2', 'evt-3']);
    expect(entries.map((entry) => entry.ts)).toEqual([
      dayOne.toISOString(),
      dayOne.toISOString(),
      dayTwo.toISOString(),
    ]);
  });

  it('returns a typed failure result and warn-logs on IO failure (never silent, never throws)', () => {
    fs.mkdirSync(baseDir, { recursive: true });
    // A regular file blocks the recursive directory creation underneath it.
    const blocker = path.join(baseDir, 'blocker.txt');
    fs.writeFileSync(blocker, 'not a directory', 'utf8');
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => {});

    const journal = new SelfModificationJournal({ journalDir: path.join(blocker, 'journal') });
    const result = journal.record(buildEntry());

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeTruthy();
    }
    expect(warnSpy).toHaveBeenCalled();
    const message = String(warnSpy.mock.calls[0]?.[0] || '');
    expect(message).toContain('[Self Modification Journal] append failed');
  });

  it('exposes the daily journal file path derived from the injected clock', () => {
    const journalDir = path.join(baseDir, 'path-probe');
    const fixed = new Date('2026-10-03T23:59:59.999Z');
    const journal = new SelfModificationJournal({ journalDir, now: () => fixed });

    expect(journal.getJournalFilePath()).toBe(path.join(journalDir, 'journal-2026-10-03.jsonl'));
  });
});
