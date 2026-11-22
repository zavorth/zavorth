import fs from 'node:fs';
import path from 'node:path';
import { createGitHubAdapter, isTrustedRun } from '../../scripts/test-governance/adapters/github.mjs';
import { readGovernanceDirectory, writeJsonAtomic } from '../../scripts/test-governance/adapters/filesystem.mjs';
import { buildHistory } from '../../scripts/test-governance/core/history.mjs';
import { normalizeExecutionReport } from '../../scripts/test-governance/core/reports.mjs';
import { governanceRoot, loadGovernanceValidator, readGovernanceConfig } from '../../scripts/test-governance/schemas.mjs';

const validator = loadGovernanceValidator();
const policy = readGovernanceConfig('config/test-governance/policy.json', 'policy', validator);
const valid = JSON.parse(fs.readFileSync(path.join(governanceRoot, 'tests/fixtures/test-governance/valid-report.v2.json'), 'utf8'));
let sequence = 0;

function scratch(name: string) {
  sequence += 1;
  return path.join('.cache', 'governance-adapter-tests', `${process.pid}-${sequence}-${name}`);
}

function writeFixture(directory: string, name: string, value: unknown) {
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, name), JSON.stringify(value));
}

describe('test governance adapters', () => {
  it('reads valid local evidence, isolates invalid JSON and demotes local history', () => {
    const directory = scratch('filesystem');
    writeFixture(directory, 'valid.json', valid);
    writeFixture(directory, 'invalid.json', { kind: 'test-governance.execution-report', schemaVersion: 2 });
    const entry = normalizeExecutionReport(valid, { validate: validator.validate, trusted: true });
    const history = buildHistory({ reports: [entry], policy, generatedAt: '2026-11-22T00:00:00.000Z' });
    writeFixture(directory, 'history.json', history);
    const loaded = readGovernanceDirectory({ root: governanceRoot, input: directory, policy, validator });
    expect(loaded.reports).toHaveLength(1);
    expect(loaded.invalidInputs).toHaveLength(1);
    expect(loaded.histories[0].observations[0].trusted).toBe(false);
    expect(loaded.histories[0].fileProfiles[0].samples[0].trusted).toBe(false);
  });

  it('does not echo malformed JSON payload fragments in rejected-input diagnostics', () => {
    const directory = scratch('malformed-json');
    fs.mkdirSync(path.join(governanceRoot, directory), { recursive: true });
    fs.writeFileSync(
      path.join(governanceRoot, directory, 'invalid.json'),
      '{"kind":"test-governance.execution-report","schemaVersion":2,"secret":"do-not-echo",}',
    );
    const loaded = readGovernanceDirectory({ root: governanceRoot, input: directory, policy, validator });
    expect(loaded.invalidInputs).toEqual([
      { reference: `${directory}/invalid.json`.replace(/\\/g, '/'), reason: 'Invalid JSON syntax.' },
    ]);
    expect(JSON.stringify(loaded.invalidInputs)).not.toContain('do-not-echo');
  });

  it('fails clearly for a missing directory and refuses output root escapes', () => {
    expect(() => readGovernanceDirectory({
      root: governanceRoot,
      input: '.cache/definitely-missing-governance-input',
      policy,
      validator,
    })).toThrow('input directory not found');
    expect(() => writeJsonAtomic(governanceRoot, '../outside-governance.json', {})).toThrow('escapes the allowed root');
  });

  it('does not traverse symbolic-link directories', () => {
    const directory = scratch('symlink');
    const input = path.join(directory, 'input');
    const target = path.join(directory, 'target');
    writeFixture(target, 'valid.json', valid);
    fs.mkdirSync(input, { recursive: true });
    fs.symlinkSync(path.resolve(governanceRoot, target), path.join(input, 'linked'), 'junction');
    const loaded = readGovernanceDirectory({ root: governanceRoot, input, policy, validator });
    expect(loaded.reports).toEqual([]);
    expect(loaded.invalidInputs).toEqual([
      expect.objectContaining({ reason: 'Symbolic-link inputs are rejected.' }),
    ]);
  });

  it('accepts only successful trusted main-branch runs', () => {
    expect(isTrustedRun({
      id: 1,
      event: 'schedule',
      head_branch: 'main',
      status: 'completed',
      conclusion: 'success',
    }, policy)).toBe(true);
    expect(isTrustedRun({
      id: 2,
      event: 'schedule',
      head_branch: 'main',
      status: 'completed',
      conclusion: 'failure',
    }, policy)).toBe(false);
    expect(isTrustedRun({ id: 3, event: 'pull_request', head_branch: 'main' }, policy)).toBe(false);
    expect(isTrustedRun({ id: 4, event: 'workflow_dispatch', head_branch: 'feature' }, policy)).toBe(false);
  });

  it('uses read-only GitHub calls and excludes the current and untrusted runs', () => {
    const calls: string[][] = [];
    const downloads: string[][] = [];
    const contexts: Array<Record<string, unknown>> = [];
    const execute = (args: string[]) => {
      calls.push(args);
      const endpoint = args[args.length - 1];
      if (args[0] === 'run') {
        downloads.push(args);
        return '';
      }
      if (endpoint.includes('/runs?')) {
        return JSON.stringify({ workflow_runs: [
          { id: 1, run_attempt: 2, event: 'schedule', head_branch: 'main', status: 'completed', conclusion: 'success', created_at: '2026-11-21T00:00:00Z' },
          { id: 2, event: 'pull_request', head_branch: 'main', status: 'completed', conclusion: 'success', created_at: '2026-11-22T00:00:00Z' },
          { id: 3, event: 'push', head_branch: 'main', status: 'completed', conclusion: 'success', created_at: '2026-11-20T00:00:00Z' },
          { id: 4, event: 'workflow_dispatch', head_branch: 'feature', status: 'completed', conclusion: 'success', created_at: '2026-11-23T00:00:00Z' },
        ] });
      }
      return JSON.stringify({ artifacts: [{ id: 10, name: 'nightly-test-history', expired: false, size_in_bytes: 100 }] });
    };
    const adapter = createGitHubAdapter({
      execute,
      readDirectory: (options: { contextOverride: Record<string, unknown> }) => {
        contexts.push(options.contextOverride);
        return { reports: [], histories: [], invalidInputs: [] };
      },
    });
    const result = adapter.loadHistory({
      root: governanceRoot,
      repository: 'zavorth/zavorth',
      downloadDirectory: '.cache/governance-adapter-tests/github',
      policy,
      validator,
      currentRunId: '3',
    });
    expect(result.runs.map((run: { runId: string }) => run.runId)).toEqual(['1']);
    expect(result.discarded).toEqual([
      { reason: 'current-run-excluded', count: 1 },
      { reason: 'run-not-trusted-success', count: 2 },
    ]);
    expect(downloads).toHaveLength(1);
    expect(downloads[0]).toContain('1');
    expect(contexts[0]).toMatchObject({ runId: '1', runAttempt: '2', eventName: 'schedule', ref: 'refs/heads/main' });
    expect(calls.filter((args) => args[0] === 'api').every((args) => args[1] === '--method' && args[2] === 'GET')).toBe(true);
    expect(JSON.stringify(calls)).not.toContain('POST');
    expect(JSON.stringify(calls)).not.toContain('PATCH');
  });

  it('verifies current-run provenance through a read-only API call', () => {
    const calls: string[][] = [];
    const execute = (args: string[]) => {
      calls.push(args);
      return JSON.stringify({
        id: 99,
        run_attempt: 3,
        name: 'Test Governance',
        path: '.github/workflows/test-governance.yml',
        event: 'workflow_dispatch',
        head_branch: 'main',
        head_sha: 'abc123',
        status: 'in_progress',
        conclusion: null,
      });
    };
    const adapter = createGitHubAdapter({ execute });
    const context = adapter.loadRunContext({
      repository: 'zavorth/zavorth',
      runId: '99',
      policy,
    });
    expect(context).toMatchObject({
      repository: 'zavorth/zavorth',
      runId: '99',
      runAttempt: '3',
      eventName: 'workflow_dispatch',
      ref: 'refs/heads/main',
      sha: 'abc123',
    });
    expect(calls).toEqual([[
      'api',
      '--method',
      'GET',
      'repos/zavorth/zavorth/actions/runs/99',
    ]]);
    const failedAdapter = createGitHubAdapter({
      execute: () => JSON.stringify({
        id: 100,
        event: 'schedule',
        head_branch: 'main',
        status: 'completed',
        conclusion: 'failure',
      }),
    });
    expect(() => failedAdapter.loadRunContext({
      repository: 'zavorth/zavorth',
      runId: '100',
      policy,
    })).toThrow('completed unsuccessful');
  });

  it('counts run-limit and unusable-artifact losses explicitly', () => {
    const execute = (args: string[]) => {
      const endpoint = args[args.length - 1];
      if (endpoint.includes('/runs?')) {
        return JSON.stringify({ workflow_runs: [10, 11, 12, 13].map((id) => ({
          id,
          event: 'schedule',
          head_branch: 'main',
          status: 'completed',
          conclusion: 'success',
          created_at: `2026-11-${id}T00:00:00Z`,
        })) });
      }
      if (endpoint.includes('/13/')) {
        return JSON.stringify({ artifacts: [] });
      }
      if (endpoint.includes('/12/')) {
        return JSON.stringify({ artifacts: [{ id: 12, name: 'nightly-test-history', expired: true, size_in_bytes: 10 }] });
      }
      return JSON.stringify({ artifacts: [{ id: 11, name: 'nightly-test-history', expired: false, size_in_bytes: policy.limits.maxHistoryBytes + 1 }] });
    };
    const adapter = createGitHubAdapter({ execute });
    const result = adapter.loadHistory({
      root: governanceRoot,
      repository: 'zavorth/zavorth',
      downloadDirectory: '.cache/governance-adapter-tests/discards',
      policy: { ...policy, limits: { ...policy.limits, maxRuns: 3 } },
      validator,
    });
    expect(result.runs).toEqual([]);
    expect(result.discarded).toEqual([
      { reason: 'artifact-expired', count: 1 },
      { reason: 'artifact-missing', count: 1 },
      { reason: 'artifact-oversized', count: 1 },
      { reason: 'run-limit', count: 1 },
    ]);
  });
});
