import fs from 'node:fs';
import path from 'node:path';
import { buildHistory } from '../../scripts/test-governance/core/history.mjs';
import { normalizeExecutionReport } from '../../scripts/test-governance/core/reports.mjs';
import { loadGovernanceValidator, readGovernanceConfig } from '../../scripts/test-governance/schemas.mjs';

const validator = loadGovernanceValidator();
const policy = readGovernanceConfig('config/test-governance/policy.json', 'policy', validator);
const valid = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../fixtures/test-governance/valid-report.v2.json'), 'utf8'));

interface EntryOptions {
  runId?: string;
  attempt?: string;
  durationMs?: number;
  createdAt?: string;
  trusted?: boolean;
  shard?: string | null;
  files?: unknown;
}

function entry({
  runId = '1',
  attempt = '1',
  durationMs = 60000,
  createdAt = '2026-11-21T12:00:00.000Z',
  trusted = true,
  shard = null,
  files = undefined,
}: EntryOptions = {}) {
  const report = structuredClone(valid);
  report.createdAt = createdAt;
  report.context.runId = runId;
  report.context.runAttempt = attempt;
  report.selection.shard = shard;
  report.totalDurationMs = durationMs;
  report.groups[0].durationMs = durationMs;
  if (files) {
    report.files = files;
  }
  return normalizeExecutionReport(report, {
    validate: validator.validate,
    source: `artifact-${runId}-${attempt}-${shard || 'full'}.json`,
    trusted,
  });
}

describe('test governance history', () => {
  it('deduplicates exact retries by attempt but preserves a new attempt', () => {
    const history = buildHistory({
      reports: [entry(), entry(), entry({ attempt: '2' })],
      policy,
      generatedAt: '2026-11-22T00:00:00.000Z',
    });
    expect(history.observations).toHaveLength(2);
    expect(history.observations.map((item: { identity: { runAttempt: string } }) => item.identity.runAttempt).sort()).toEqual(['1', '2']);
    expect(history.discarded).toContainEqual({ reason: 'duplicate-observation', count: 1 });
    expect(history.discarded).toContainEqual({ reason: 'duplicate-file-sample', count: 1 });
  });

  it('quarantines all versions of a conflicting identity', () => {
    const history = buildHistory({
      reports: [entry(), entry({ durationMs: 90000 })],
      policy,
      generatedAt: '2026-11-22T00:00:00.000Z',
    });
    expect(history.observations).toEqual([]);
    expect(history.fileProfiles).toEqual([]);
    expect(history.conflicts).toHaveLength(1);
    expect(history.conflicts[0].contentHashes).toHaveLength(2);
  });

  it('is deterministic regardless of report ingestion order', () => {
    const reports = [entry({ runId: '2', createdAt: '2026-11-21T13:00:00.000Z' }), entry({ runId: '1' })];
    const options = { policy, generatedAt: '2026-11-22T00:00:00.000Z' };
    expect(buildHistory({ reports, ...options })).toEqual(buildHistory({ reports: [...reports].reverse(), ...options }));
  });

  it('applies group retention and retains at most five file samples', () => {
    const reports = Array.from({ length: 6 }, (_, index) => entry({
      runId: String(index + 1),
      createdAt: `2026-11-${String(15 + index).padStart(2, '0')}T12:00:00.000Z`,
    }));
    reports.push(entry({ runId: 'old', createdAt: '2026-01-01T00:00:00.000Z' }));
    const history = buildHistory({ reports, policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    expect(history.observations).toHaveLength(6);
    expect(history.fileProfiles[0].samples).toHaveLength(5);
    expect(history.discarded).toContainEqual({ reason: 'group-retention-expired', count: 1 });
    expect(history.discarded).toContainEqual({ reason: 'file-sample-limit', count: 1 });
  });

  it('never promotes filesystem input using forged GitHub context', () => {
    const local = entry({ trusted: false });
    const remote = entry({ runId: '2', trusted: true });
    const history = buildHistory({ reports: [local, remote], policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    expect(history.observations.find((item: { identity: { runId: string } }) => item.identity.runId === '1').trusted).toBe(false);
    expect(history.observations.find((item: { identity: { runId: string } }) => item.identity.runId === '2').trusted).toBe(true);
  });

  it('merges prior history without reintroducing conflicting observations', () => {
    const previous = buildHistory({
      reports: [entry(), entry({ durationMs: 90000 })],
      policy,
      generatedAt: '2026-11-22T00:00:00.000Z',
    });
    validator.validate('history', previous);
    const merged = buildHistory({
      reports: [entry({ runId: '2' })],
      histories: [previous],
      policy,
      generatedAt: '2026-11-23T00:00:00.000Z',
    });
    expect(merged.observations).toHaveLength(1);
    expect(merged.observations[0].identity.runId).toBe('2');
    expect(merged.conflicts).toHaveLength(1);
  });

  it('bounds serialized conflicts and hashes without reintroducing observations', () => {
    const reports = ['1', '2', '3'].flatMap((runId) => (
      [60000, 90000, 120000].map((durationMs) => entry({ runId, durationMs }))
    ));
    const boundedPolicy = {
      ...policy,
      limits: { ...policy.limits, maxConflicts: 2, maxConflictHashes: 2 },
    };
    const history = buildHistory({
      reports,
      policy: boundedPolicy,
      generatedAt: '2026-11-22T00:00:00.000Z',
    });
    expect(history.observations).toEqual([]);
    expect(history.conflicts).toHaveLength(2);
    expect(history.conflicts.every((conflict: { contentHashes: string[] }) => conflict.contentHashes.length === 2)).toBe(true);
    expect(history.discarded).toContainEqual({ reason: 'conflict-limit', count: 1 });
    expect(history.discarded).toContainEqual({ reason: 'conflict-hash-limit', count: 3 });
    validator.validate('history', history);
  });

  it('bounds discard reasons with an explicit overflow counter', () => {
    const boundedPolicy = { ...policy, limits: { ...policy.limits, maxDiscardReasons: 2 } };
    const history = buildHistory({
      policy: boundedPolicy,
      generatedAt: '2026-11-22T00:00:00.000Z',
      discarded: [
        { reason: 'z-last', count: 1 },
        { reason: 'a-first', count: 2 },
        { reason: 'b-middle', count: 3 },
      ],
    });
    expect(history.discarded).toEqual([
      { reason: 'a-first', count: 2 },
      { reason: 'discard-reason-limit', count: 2 },
    ]);
    validator.validate('history', history);
  });
});
