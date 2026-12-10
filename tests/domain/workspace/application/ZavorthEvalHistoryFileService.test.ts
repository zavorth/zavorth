import fs from 'fs';
import os from 'os';
import path from 'path';
import { ZavorthEvalHistorySqliteService } from '../../../../src/domain/workspace/application/ZavorthEvalHistorySqliteService.js';
import { Database } from '../../../../src/shared/infrastructure/storage/Database';
import { config } from '../../../../src/shared/config/index';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

// The suite keeps its historical file path so the test ratchet never sees a
// deleted suite; the service under test is the SQLite-backed replacement.
describe('ZavorthEvalHistorySqliteService', () => {
  const originalDbPath = config.dbPath;
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-eval-history-'));
    (asPartial(config)).dbPath = path.join(tempDir, 'eval-history.db');
  });

  afterEach(() => {
    ((asPartial(Database)).instance as Database | null)?.close?.();
    (asPartial(config)).dbPath = originalDbPath;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('captures eval windows and exposes trend deltas', () => {
    let currentDate = new Date('2026-04-12T12:00:00.000Z');
    const service = new ZavorthEvalHistorySqliteService({
      now: () => currentDate,
      captureIntervalMs: 60_000,
    });

    service.capture({
      generatedAt: '2026-04-12T12:00:00.000Z',
      windowHours: 168,
      summary: {
        posture: 'attention',
        scorecards: 3,
        datasets: 2,
        regressions: 1,
        telemetrySignals: 4,
      },
      telemetry: {
        traceCount: 2,
        failureEvents: 0,
      },
      narrative: {
        headline: 'Channel mesh com pontos de atencao',
      },
    });

    currentDate = new Date('2026-04-12T12:05:00.000Z');

    const snapshot = service.capture({
      generatedAt: '2026-04-12T12:05:00.000Z',
      windowHours: 168,
      summary: {
        posture: 'healthy',
        scorecards: 4,
        datasets: 3,
        regressions: 0,
        telemetrySignals: 5,
      },
      telemetry: {
        traceCount: 3,
        failureEvents: 0,
      },
      narrative: {
        headline: 'Channel mesh estavel',
      },
    });

    expect(snapshot.file).toBe('sqlite://eval_history_entries');
    expect(snapshot.available).toBe(true);
    expect(snapshot.entries).toBe(2);
    expect(snapshot.latestPosture).toBe('healthy');
    expect(snapshot.delta.scorecards).toBe(1);
    expect(snapshot.delta.regressions).toBe(-1);
    expect(snapshot.trend).toHaveLength(2);
    expect(snapshot.baseline).toEqual(expect.objectContaining({
      available: true,
      comparableWindows: 2,
    }));
    expect(snapshot.retention).toEqual(expect.objectContaining({
      maxEntries: expect.any(Number),
      compacted: false,
    }));
    expect(snapshot.trend[0].manifestHash).toEqual(expect.any(String));

    // A fresh service instance reads the same SQLite-backed history.
    const reopened = new ZavorthEvalHistorySqliteService({ now: () => currentDate });
    const persisted = reopened.readHistory();
    expect(persisted.entries).toBe(2);
    expect(persisted.latestPosture).toBe('healthy');
  });
});
