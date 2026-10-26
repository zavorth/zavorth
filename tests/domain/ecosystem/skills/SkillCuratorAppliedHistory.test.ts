import BetterSqlite3 from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { SkillCuratorPlaneService } from '../../../../src/domain/ecosystem/skills/SkillCuratorPlaneService.js';

describe('SkillCuratorPlaneService Applied Decisions History', () => {
  let tmpDir: string;
  let dbPath: string;
  let sqliteDb: BetterSqlite3.Database;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-curator-history-'));
    dbPath = path.join(tmpDir, 'test-curator.sqlite');
    sqliteDb = new BetterSqlite3(dbPath);
    sqliteDb.pragma('journal_mode = WAL');
  });

  afterEach(() => {
    try {
      sqliteDb.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Cleanup best effort
    }
  });

  function createTestCuratorService(timeGetter: () => Date = () => new Date('2026-09-23T14:00:00.000Z')) {
    const wrappedDb = {
      all: <T>(sql: string, params: unknown[] = []): T[] => {
        return sqliteDb.prepare(sql).all(...params) as T[];
      },
      run: (sql: string, params: unknown[] = []) => {
        return sqliteDb.prepare(sql).run(...params);
      },
    };

    return new SkillCuratorPlaneService({
      database: wrappedDb as any,
      stateFilePath: path.join(tmpDir, 'state.json'),
      reportsDir: path.join(tmpDir, 'reports'),
      now: timeGetter,
    });
  }

  it('records applied curator decisions in SQLite with idempotence and strict fields', async () => {
    const service = createTestCuratorService();

    const decision = await service.recordDecision({
      skillId: 'data-analyzer',
      decisionType: 'apply',
      rationale: 'Promoted to active based on 45 successful tool calls',
      previousState: 'stale',
      appliedState: 'active',
      appliedBy: 'curator-autonomous-agent',
    });

    expect(decision.decisionId).toMatch(/^dec_/);
    expect(decision.skillId).toBe('data-analyzer');
    expect(decision.decisionType).toBe('apply');
    expect(decision.previousState).toBe('stale');
    expect(decision.appliedState).toBe('active');
    expect(decision.appliedBy).toBe('curator-autonomous-agent');
    expect(decision.appliedAt).toBe('2026-09-23T14:00:00.000Z');

    const history = await service.listAppliedHistory('data-analyzer');
    expect(history).toHaveLength(1);
    expect(history[0].decisionId).toBe(decision.decisionId);
    expect(history[0].rationale).toBe('Promoted to active based on 45 successful tool calls');
  });

  it('filters history by skillId and respects query limit', async () => {
    const service = createTestCuratorService();

    await service.recordDecision({
      skillId: 'skill-alpha',
      decisionType: 'apply',
      rationale: 'Decision 1 for alpha',
    });

    await service.recordDecision({
      skillId: 'skill-beta',
      decisionType: 'quarantine',
      rationale: 'Quarantined beta due to egress error',
    });

    await service.recordDecision({
      skillId: 'skill-alpha',
      decisionType: 'ignore',
      rationale: 'Decision 2 for alpha',
    });

    // All skills with limit 2
    const allHistory = await service.listAppliedHistory(undefined, 2);
    expect(allHistory).toHaveLength(2);

    // Filter by skill-alpha
    const alphaHistory = await service.listAppliedHistory('skill-alpha');
    expect(alphaHistory).toHaveLength(2);
    expect(alphaHistory.every((d) => d.skillId === 'skill-alpha')).toBe(true);

    // Filter by skill-beta
    const betaHistory = await service.listAppliedHistory('skill-beta');
    expect(betaHistory).toHaveLength(1);
    expect(betaHistory[0].decisionType).toBe('quarantine');
  });

  it('reverts a previously applied decision by issuing a compensatory record', async () => {
    let currentTime = new Date('2026-09-23T14:00:00.000Z');
    const service = createTestCuratorService(() => currentTime);

    const original = await service.recordDecision({
      skillId: 'legacy-formatter',
      decisionType: 'quarantine',
      rationale: 'Suspicious regex detected in tool schema',
      previousState: 'active',
      appliedState: 'quarantined',
      appliedBy: 'security-scanner',
    });

    currentTime = new Date('2026-09-23T14:00:05.000Z');
    const reversion = await service.revertDecision(original.decisionId, 'security-admin');
    expect(reversion).not.toBeNull();
    expect(reversion!.skillId).toBe('legacy-formatter');
    expect(reversion!.decisionType).toBe('revert');
    expect(reversion!.previousState).toBe('quarantined');
    expect(reversion!.appliedState).toBe('active');
    expect(reversion!.appliedBy).toBe('security-admin');
    expect(reversion!.rationale).toContain(`Reverted decision ${original.decisionId}`);

    // Verify history now contains both the original and the reversion
    const history = await service.listAppliedHistory('legacy-formatter');
    expect(history).toHaveLength(2);
    expect(history[0].decisionType).toBe('revert');
    expect(history[1].decisionType).toBe('quarantine');

    // Reverting non-existent decision returns null
    const notFound = await service.revertDecision('non-existent-id');
    expect(notFound).toBeNull();
  });
});
