import fs from 'node:fs';
import path from 'node:path';
import { runGovernanceAnalysis } from '../../scripts/test-governance/cli.mjs';

const root = path.resolve(__dirname, '..', '..');

describe('test governance CLI', () => {
  it('writes validated offline artifacts and preserves invalid-input evidence', () => {
    const outputRoot = path.join('.cache', `governance-cli-${process.pid}`);
    const result = runGovernanceAnalysis({
      input: 'tests/fixtures/test-governance',
      output: path.join(outputRoot, 'analysis.json'),
      historyOutput: path.join(outputRoot, 'history.json'),
      markdownOutput: path.join(outputRoot, 'brief.md'),
      generatedAt: '2026-11-22T00:00:00.000Z',
    });
    expect(result.analysis.dataQuality.validReports).toBe(1);
    expect(result.analysis.dataQuality.invalidReports).toBe(1);
    expect(result.analysis.dataQuality.trustedObservations).toBe(0);
    expect(result.analysis.appliedChanges).toBe(false);
    expect(fs.readFileSync(path.join(root, outputRoot, 'brief.md'), 'utf8')).toContain('input.rejected');
    expect(JSON.parse(fs.readFileSync(path.join(root, outputRoot, 'history.json'), 'utf8')).discarded)
      .toContainEqual({ reason: 'invalid-input', count: 1 });
  });

  it('does not trust self-declared local GitHub metadata without API verification', () => {
    const outputRoot = path.join('.cache', `governance-cli-github-${process.pid}`);
    const result = runGovernanceAnalysis({
      provider: 'github',
      repository: 'zavorth/zavorth',
      input: 'tests/fixtures/test-governance',
      output: path.join(outputRoot, 'analysis.json'),
      historyOutput: path.join(outputRoot, 'history.json'),
      markdownOutput: path.join(outputRoot, 'brief.md'),
      generatedAt: '2026-11-22T00:00:00.000Z',
      currentRunId: '99',
      currentEligible: false,
      githubAdapter: {
        loadHistory: () => ({
          reports: [],
          histories: [],
          invalidInputs: [],
          runs: [],
          discarded: [{ reason: 'artifact-missing', count: 2 }],
        }),
      },
    });
    expect(result.analysis.dataQuality.trustedObservations).toBe(0);
    expect(result.analysis.dataQuality.untrustedObservations).toBe(1);
    expect(result.history.discarded).toContainEqual({ reason: 'artifact-missing', count: 2 });
    expect(result.remoteRuns).toEqual([]);
  });

  it('trusts current reports only with eligible API-verified run metadata', () => {
    const outputRoot = path.join('.cache', `governance-cli-verified-${process.pid}`);
    const result = runGovernanceAnalysis({
      provider: 'github',
      repository: 'zavorth/zavorth',
      input: 'tests/fixtures/test-governance',
      output: path.join(outputRoot, 'analysis.json'),
      historyOutput: path.join(outputRoot, 'history.json'),
      markdownOutput: path.join(outputRoot, 'brief.md'),
      generatedAt: '2026-11-22T00:00:00.000Z',
      currentRunId: '99',
      currentEligible: true,
      githubEnvironment: {
        GITHUB_ACTIONS: 'true',
        GITHUB_REPOSITORY: 'zavorth/zavorth',
        GITHUB_RUN_ID: '99',
        GITHUB_EVENT_NAME: 'workflow_dispatch',
        GITHUB_REF: 'refs/heads/main',
      },
      githubAdapter: {
        loadRunContext: () => ({
          provider: 'github',
          repository: 'zavorth/zavorth',
          workflow: 'Test Governance',
          workflowId: 'test-governance.yml',
          runId: '99',
          runAttempt: '3',
          jobAttempt: '1',
          eventName: 'workflow_dispatch',
          ref: 'refs/heads/main',
          sha: 'verified-sha',
        }),
        loadHistory: () => ({ reports: [], histories: [], invalidInputs: [], runs: [], discarded: [] }),
      },
    });
    expect(result.analysis.dataQuality.trustedObservations).toBe(1);
    expect(result.history.observations[0].identity).toMatchObject({
      repository: 'zavorth/zavorth',
      runId: '99',
      runAttempt: '3',
    });
  });

  it('rejects a mismatch between the runner environment and verified run', () => {
    expect(() => runGovernanceAnalysis({
      provider: 'github',
      repository: 'zavorth/zavorth',
      input: 'tests/fixtures/test-governance',
      currentRunId: '99',
      currentEligible: true,
      githubEnvironment: {
        GITHUB_ACTIONS: 'true',
        GITHUB_REPOSITORY: 'zavorth/zavorth',
        GITHUB_RUN_ID: '99',
        GITHUB_EVENT_NAME: 'workflow_dispatch',
        GITHUB_REF: 'refs/heads/main',
      },
      githubAdapter: {
        loadRunContext: () => ({
          eventName: 'schedule',
          ref: 'refs/heads/main',
        }),
      },
    })).toThrow('environment does not match');
  });
});
