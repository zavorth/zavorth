import fs from 'node:fs';
import path from 'node:path';
import { analyzeGovernance } from '../../scripts/test-governance/core/analysis.mjs';
import { buildHistory } from '../../scripts/test-governance/core/history.mjs';
import { renderAnalysisMarkdown } from '../../scripts/test-governance/core/markdown.mjs';
import { normalizeExecutionReport } from '../../scripts/test-governance/core/reports.mjs';
import { assignLpt } from '../../scripts/test-governance/core/recommendations.mjs';
import { loadGovernanceValidator, readGovernanceConfig } from '../../scripts/test-governance/schemas.mjs';

const validator = loadGovernanceValidator();
const policy = readGovernanceConfig('config/test-governance/policy.json', 'policy', validator);
const baseline = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../config/test-time-ratchet.json'), 'utf8'),
);
const template = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../fixtures/test-governance/valid-report.v2.json'), 'utf8'));

function report(
  runId: string,
  durationSeconds: number,
  shard: string | null = null,
  fileDurations = [60000],
  fileOffset = 0,
  groupId = 'api',
) {
  const value = structuredClone(template);
  value.context.runId = runId;
  value.createdAt = `2026-11-${String(10 + Number(runId.slice(-1)) || 1).padStart(2, '0')}T12:00:00.000Z`;
  value.selection.shard = shard;
  value.totalDurationMs = durationSeconds * 1000;
  value.groups[0].id = groupId;
  value.groups[0].durationMs = durationSeconds * 1000;
  value.scope.expectedGroupIds = [groupId];
  value.files = fileDurations.map((durationMs, index) => ({
    groupId,
    path: `tests/api/${groupId}-File${index + fileOffset}.test.ts`,
    status: 'passed',
    durationMs,
    testCounts: { total: 1, passed: 1, failed: 0, pending: 0, todo: 0 },
  }));
  return normalizeExecutionReport(value, {
    validate: validator.validate,
    trusted: true,
    source: `${runId}-${shard || 'full'}.json`,
  });
}

describe('test governance recommendations', () => {
  it('suggests a p95 baseline only after five eligible trusted samples', () => {
    const durations = [60, 70, 80, 90, 100];
    const history = buildHistory({
      reports: durations.map((duration, index) => report(String(index + 1), duration)),
      policy,
      generatedAt: '2026-11-22T00:00:00.000Z',
    });
    const analysis = analyzeGovernance({ history, baseline, policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    expect(analysis.baselineSuggestions).toHaveLength(1);
    expect(analysis.baselineSuggestions[0]).toMatchObject({
      groupId: 'api',
      p95DurationMs: 100000,
      suggestedBudgetSeconds: 120,
      sampleCount: 5,
      applied: false,
    });
    validator.validate('analysis', analysis);
    expect(renderAnalysisMarkdown(analysis)).toContain('Applied changes: **false**');
  });

  it('reports insufficient baseline evidence instead of inventing a budget', () => {
    const history = buildHistory({
      reports: [report('1', 60), report('2', 70)],
      policy,
      generatedAt: '2026-11-22T00:00:00.000Z',
    });
    const analysis = analyzeGovernance({ history, baseline, policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    expect(analysis.baselineSuggestions).toEqual([]);
    expect(analysis.dataQuality.insufficientEvidence).toContain('baseline:api: 2/5 eligible trusted samples');
  });

  it('uses deterministic LPT tie breaks', () => {
    const files = [
      { path: 'b.test.ts', durationMs: 50 },
      { path: 'a.test.ts', durationMs: 50 },
      { path: 'c.test.ts', durationMs: 20 },
    ];
    expect(assignLpt(files, 2)).toEqual(assignLpt([...files].reverse(), 2));
    expect(assignLpt(files, 2)[0].paths).toEqual(['a.test.ts', 'c.test.ts']);
  });

  it('recommends an advisory LPT assignment only above the improvement threshold', () => {
    const reports = [];
    for (let run = 1; run <= 3; run += 1) {
      reports.push(report(`${run}1`, 90, '1/2', [50000, 40000]));
      reports.push(report(`${run}2`, 10, '2/2', [10000], 2));
    }
    const history = buildHistory({ reports, policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    const analysis = analyzeGovernance({ history, baseline, policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    expect(analysis.shardRecommendations).toHaveLength(1);
    expect(analysis.shardRecommendations[0]).toMatchObject({
      groupId: 'api',
      currentShardCount: 2,
      suggestedShardCount: 2,
      suggestedEstimatedMaxDurationMs: 50000,
      advisory: true,
      applied: false,
    });
    expect(analysis.shardRecommendations[0].limitations[0]).toContain('Native Jest');
    validator.validate('analysis', analysis);
  });

  it('emits actionable findings without raw logs or autonomous actions', () => {
    const current = report('99', 200);
    current.report.groups[0].status = 'failed';
    current.report.groups[0].exitCode = 1;
    const history = buildHistory({ reports: [current], policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    const analysis = analyzeGovernance({
      reports: [current],
      history,
      baseline,
      policy,
      generatedAt: '2026-11-22T00:00:00.000Z',
      invalidInputs: [{ reference: 'bad.json', reason: 'Invalid schema' }],
    });
    expect(analysis.findings.map((item: { id: string }) => item.id)).toContain('execution.failed');
    expect(analysis.findings.map((item: { id: string }) => item.id)).toContain('input.rejected');
    expect(analysis.appliedChanges).toBe(false);
    expect(analysis.requiresHumanApproval).toBe(true);
    expect(JSON.stringify(analysis)).not.toContain('at Object.<anonymous>');
    validator.validate('analysis', analysis);
  });

  it('bounds findings deterministically and sanitizes oversized diagnostic text', () => {
    const history = buildHistory({ reports: [], policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    const boundedPolicy = {
      ...policy,
      limits: { ...policy.limits, maxFindings: 3 },
    };
    const invalidInputs = Array.from({ length: 5 }, (_, index) => ({
      reference: `${index}-${'x'.repeat(5000)}`,
      reason: `bad\nreason-${index}`,
    }));
    const analysis = analyzeGovernance({
      history,
      baseline,
      policy: boundedPolicy,
      generatedAt: '2026-11-22T00:00:00.000Z',
      invalidInputs,
    });
    expect(analysis.findings).toHaveLength(3);
    expect(analysis.dataQuality.invalidReports).toBe(5);
    expect(analysis.dataQuality.discarded).toContainEqual({ reason: 'finding-limit', count: 3 });
    expect(analysis.findings[0].evidence[0].reference).toHaveLength(4096);
    expect(analysis.findings[0].evidence[0].observed).toBe('bad reason-0');
    validator.validate('analysis', analysis);
  });

  it('bounds insufficient-evidence output while retaining its discarded count', () => {
    const reports = ['api', 'security', 'channels'].map((groupId, index) => report(
      `${groupId}-1`,
      60 + index,
      null,
      [60000],
      0,
      groupId,
    ));
    const history = buildHistory({ reports, policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    const boundedPolicy = {
      ...policy,
      limits: { ...policy.limits, maxInsufficientEvidence: 2 },
    };
    const analysis = analyzeGovernance({
      history: { ...history, fileProfiles: [] },
      baseline,
      policy: boundedPolicy,
      generatedAt: '2026-11-22T00:00:00.000Z',
    });
    expect(analysis.dataQuality.insufficientEvidence).toHaveLength(2);
    expect(analysis.dataQuality.discarded).toContainEqual({ reason: 'insufficient-evidence-limit', count: 1 });
    validator.validate('analysis', analysis);
  });

  it('bounds baseline suggestions by the configured group ceiling', () => {
    const reports = ['api', 'security'].flatMap((groupId) => (
      [60, 70, 80, 90, 100].map((duration, index) => report(
        `${groupId}-${index + 1}`,
        duration,
        null,
        [duration * 1000],
        0,
        groupId,
      ))
    ));
    const history = buildHistory({ reports, policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    const boundedPolicy = { ...policy, limits: { ...policy.limits, maxGroups: 1 } };
    const analysis = analyzeGovernance({
      history,
      baseline,
      policy: boundedPolicy,
      generatedAt: '2026-11-22T00:00:00.000Z',
    });
    expect(analysis.baselineSuggestions).toHaveLength(1);
    expect(analysis.dataQuality.discarded).toContainEqual({ reason: 'baseline-suggestion-limit', count: 1 });
    validator.validate('analysis', analysis);
  });

  it('rejects oversized shard assignments instead of omitting files', () => {
    const reports = [];
    for (let run = 1; run <= 3; run += 1) {
      reports.push(report(`${run}1`, 90, '1/2', [50000, 40000]));
      reports.push(report(`${run}2`, 10, '2/2', [10000], 2));
    }
    const history = buildHistory({ reports, policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    const boundedPolicy = { ...policy, limits: { ...policy.limits, maxFilesPerReport: 2 } };
    const analysis = analyzeGovernance({
      history,
      baseline,
      policy: boundedPolicy,
      generatedAt: '2026-11-22T00:00:00.000Z',
    });
    expect(analysis.shardRecommendations).toEqual([]);
    expect(analysis.dataQuality.insufficientEvidence).toContain(
      'shards:api: 3 eligible files exceed the 2-file advisory limit',
    );
    expect(analysis.dataQuality.discarded).toContainEqual({ reason: 'shard-file-limit', count: 1 });
    validator.validate('analysis', analysis);
  });

  it('bounds shard recommendations by the configured group ceiling', () => {
    const reports = [];
    for (const groupId of ['api', 'security']) {
      for (let run = 1; run <= 3; run += 1) {
        reports.push(report(`${groupId}-${run}1`, 90, '1/2', [50000, 40000], 0, groupId));
        reports.push(report(`${groupId}-${run}2`, 10, '2/2', [10000], 2, groupId));
      }
    }
    const history = buildHistory({ reports, policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    const boundedPolicy = { ...policy, limits: { ...policy.limits, maxGroups: 1 } };
    const analysis = analyzeGovernance({
      history,
      baseline,
      policy: boundedPolicy,
      generatedAt: '2026-11-22T00:00:00.000Z',
    });
    expect(analysis.shardRecommendations).toHaveLength(1);
    expect(analysis.dataQuality.discarded).toContainEqual({ reason: 'shard-recommendation-limit', count: 1 });
    validator.validate('analysis', analysis);
  });

  it('does not let a newer untrusted sample redefine the trusted shard shape', () => {
    const reports = [];
    for (let run = 1; run <= 3; run += 1) {
      reports.push(report(`${run}1`, 90, '1/2', [50000, 40000]));
      reports.push(report(`${run}2`, 10, '2/2', [10000], 2));
    }
    const local = report('99', 5, '1/4', [1000, 1000, 1000]);
    local.trusted = false;
    local.report.createdAt = '2026-11-22T00:00:00.000Z';
    reports.push(local);
    const history = buildHistory({ reports, policy, generatedAt: '2026-11-23T00:00:00.000Z' });
    const analysis = analyzeGovernance({
      history,
      baseline,
      policy,
      generatedAt: '2026-11-23T00:00:00.000Z',
    });
    expect(analysis.shardRecommendations).toHaveLength(1);
    expect(analysis.shardRecommendations[0]).toMatchObject({
      currentShardCount: 2,
      suggestedShardCount: 2,
    });
    validator.validate('analysis', analysis);
  });

  it.each([
    { selectionMode: 'affected', runState: 'complete' },
    { selectionMode: 'full', runState: 'in-progress' },
  ])('excludes $selectionMode/$runState file timings from LPT', ({ selectionMode, runState }) => {
    const reports = [];
    for (let run = 1; run <= 3; run += 1) {
      const first = report(`${run}1`, 90, '1/2', [50000, 40000]);
      const second = report(`${run}2`, 10, '2/2', [10000], 2);
      for (const entry of [first, second]) {
        entry.report.selection.mode = selectionMode;
        entry.report.runState = runState;
      }
      reports.push(first, second);
    }
    const history = buildHistory({ reports, policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    const analysis = analyzeGovernance({
      history,
      baseline,
      policy,
      generatedAt: '2026-11-22T00:00:00.000Z',
    });
    expect(analysis.shardRecommendations).toEqual([]);
    expect(analysis.dataQuality.insufficientEvidence).toContain(
      'shards:api: 0/2 files have 3 trusted samples in the current shape',
    );
    validator.validate('analysis', analysis);
  });
});
