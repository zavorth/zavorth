import fs from 'node:fs';
import path from 'node:path';
import { assertBoundedJson } from '../../scripts/test-governance/core/contracts.mjs';
import { normalizeExecutionReport } from '../../scripts/test-governance/core/reports.mjs';
import { loadGovernanceValidator, readGovernanceConfig } from '../../scripts/test-governance/schemas.mjs';

const root = path.resolve(__dirname, '..', '..');
const fixture = (name: string) => JSON.parse(
  fs.readFileSync(path.join(root, 'tests', 'fixtures', 'test-governance', name), 'utf8'),
);

describe('test governance contracts', () => {
  const validator = loadGovernanceValidator();

  it('validates canonical configuration and a v2 report', () => {
    expect(readGovernanceConfig('config/test-groups.json', 'groups', validator).groups).toHaveLength(18);
    expect(readGovernanceConfig('config/test-governance/policy.json', 'policy', validator).retention.fileSamples).toBe(5);
    expect(validator.validate('executionReport', fixture('valid-report.v2.json'))).toBeTruthy();
  });

  it('rejects malformed reports without exposing input values', () => {
    expect(() => validator.validate('executionReport', fixture('malformed-report.json')))
      .toThrow(/Invalid executionReport/);
    try {
      validator.validate('executionReport', fixture('malformed-report.json'));
    } catch (error) {
      expect(String(error)).not.toContain('not-a-number');
    }
  });

  it('normalizes the legacy report without retaining unknown fields', () => {
    const legacy = {
      schemaVersion: 1,
      createdAt: '2026-11-21T12:00:00.000Z',
      context: { runId: 'local-1', environmentSecret: 'do-not-copy' },
      totalDurationMs: 1000,
      selection: { mode: 'full', shard: null },
      groups: [{ id: 'api', lane: 'fast', status: 'passed', durationMs: 1000, error: 'do-not-copy' }],
      rawLogs: 'do-not-copy',
    };
    const { report } = normalizeExecutionReport(legacy, { validate: validator.validate });
    expect(report.kind).toBe('test-governance.execution-report');
    expect(report.schemaVersion).toBe(2);
    expect(JSON.stringify(report)).not.toContain('do-not-copy');
    expect(report.groups[0].exitCode).toBe(0);
  });

  it('rejects unknown versions and semantically inconsistent files', () => {
    expect(() => normalizeExecutionReport({ schemaVersion: 3 }, { validate: validator.validate }))
      .toThrow('Unsupported execution report schemaVersion');
    const report = fixture('valid-report.v2.json');
    report.files[0].testCounts.total = 99;
    expect(() => normalizeExecutionReport(report, { validate: validator.validate }))
      .toThrow('Inconsistent test counts');
  });

  it('rejects prototype-related keys and excessive JSON depth', () => {
    expect(() => assertBoundedJson(JSON.parse('{"__proto__":{"polluted":true}}')))
      .toThrow('Forbidden JSON property');
    expect(() => assertBoundedJson({ nested: { value: true } }, { maxDepth: 1 }))
      .toThrow('depth or node limits');
  });

  it('keeps core modules free from I/O and ambient process access', () => {
    const coreRoot = path.join(root, 'scripts', 'test-governance', 'core');
    for (const name of fs.readdirSync(coreRoot).filter((entry) => entry.endsWith('.mjs'))) {
      const source = fs.readFileSync(path.join(coreRoot, name), 'utf8');
      expect(source).not.toMatch(/node:(?:fs|http|https|child_process|path|os)|process\.env|Date\.now\s*\(/);
    }
  });
});
