import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createExecutionReport } from '../../scripts/test-governance/execution-report.mjs';
import { loadGovernanceValidator } from '../../scripts/test-governance/schemas.mjs';

const root = path.resolve(__dirname, '..', '..');
const validator = loadGovernanceValidator();
const selection = {
  mode: 'full',
  requestedBase: null,
  resolvedBase: null,
  fallbackReason: null,
  shard: null,
};
const groups = [
  { id: 'api', lane: 'fast' },
  { id: 'security', lane: 'fast' },
];

describe('execution report v2 and sanitized reporter', () => {
  it('creates an in-progress checkpoint with expected unfinished scope', () => {
    const report = createExecutionReport({
      expectedGroups: groups,
      results: [{ id: 'api', status: 'passed', code: 0, durationMs: 1000, signal: null }],
      files: [],
      selection,
      totalDurationMs: 1000,
      runState: 'in-progress',
      createdAt: '2026-11-21T12:00:00.000Z',
      env: { GITHUB_ACTIONS: 'false', LOCAL_SECRET: 'not-copied' },
      validate: validator.validate,
    });
    expect(report.runState).toBe('in-progress');
    expect(report.scope.expectedGroupIds).toEqual(['api', 'security']);
    expect(report.groups).toHaveLength(1);
    expect(JSON.stringify(report)).not.toContain('not-copied');
  });

  it('rejects a complete report that omits an expected group', () => {
    expect(() => createExecutionReport({
      expectedGroups: groups,
      results: [{ id: 'api', status: 'passed', code: 0, durationMs: 1000, signal: null }],
      files: [],
      selection,
      totalDurationMs: 1000,
      runState: 'complete',
      createdAt: '2026-11-21T12:00:00.000Z',
      env: {},
      validate: validator.validate,
    })).toThrow('every expected group');
  });

  it('writes only sanitized file metrics and derives totals from test counts', () => {
    const require = createRequire(path.join(root, 'package.json'));
    const Reporter = require(path.join(root, 'scripts', 'test-governance', 'jest-sanitized-reporter.cjs'));
    const output = path.join(root, '.cache', `reporter-${process.pid}`, 'files.json');
    const previous = process.env.ZAVORTH_JEST_FILE_METRICS;
    process.env.ZAVORTH_JEST_FILE_METRICS = output;
    try {
      new Reporter().onRunComplete([], {
        testResults: [{
          testFilePath: path.join(root, 'tests', 'api', 'Example.test.ts'),
          numPassingTests: 2,
          numFailingTests: 1,
          numPendingTests: 1,
          numTodoTests: 1,
          perfStats: { runtime: 1234 },
          failureMessage: 'secret stack and stdout',
          console: ['secret stdout'],
        }],
      });
      const payload = JSON.parse(fs.readFileSync(output, 'utf8'));
      expect(payload.files).toEqual([{
        path: 'tests/api/Example.test.ts',
        status: 'failed',
        durationMs: 1234,
        testCounts: { total: 5, passed: 2, failed: 1, pending: 1, todo: 1 },
      }]);
      expect(JSON.stringify(payload)).not.toContain('secret');
    } finally {
      if (previous === undefined) {
        delete process.env.ZAVORTH_JEST_FILE_METRICS;
      } else {
        process.env.ZAVORTH_JEST_FILE_METRICS = previous;
      }
      if (fs.existsSync(output) && path.dirname(output) === path.join(root, '.cache', `reporter-${process.pid}`)) {
        fs.unlinkSync(output);
      }
    }
  });
});
