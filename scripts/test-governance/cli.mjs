#!/usr/bin/env node
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createGitHubAdapter } from './adapters/github.mjs';
import { readGovernanceDirectory, writeJsonAtomic, writeTextAtomic } from './adapters/filesystem.mjs';
import { analyzeGovernance } from './core/analysis.mjs';
import { buildHistory } from './core/history.mjs';
import { renderAnalysisMarkdown } from './core/markdown.mjs';
import { governanceRoot, loadGovernanceValidator, readGovernanceConfig } from './schemas.mjs';

function optionValue(name, fallback = null) {
  const prefix = `--${name}=`;
  const inline = process.argv.find((argument) => argument.startsWith(prefix));
  if (inline) {
    return inline.slice(prefix.length);
  }
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

export function runGovernanceAnalysis({
  provider = 'filesystem',
  input = 'coverage/test-time',
  output = 'coverage/test-governance/analysis.json',
  historyOutput = 'coverage/test-governance/history.json',
  markdownOutput = 'coverage/test-governance/brief.md',
  repository = process.env.GITHUB_REPOSITORY || null,
  workflowId = 'test-governance.yml',
  generatedAt = new Date().toISOString(),
  githubAdapter = null,
  currentRunId = process.env.GITHUB_RUN_ID || null,
  currentEligible = process.env.ZAVORTH_GOVERNANCE_CURRENT_ELIGIBLE === 'true',
  githubEnvironment = process.env,
} = {}) {
  const root = governanceRoot;
  const validator = loadGovernanceValidator();
  const policy = readGovernanceConfig('config/test-governance/policy.json', 'policy', validator);
  const baseline = JSON.parse(readFileSync(path.join(root, 'config', 'test-time-ratchet.json'), 'utf8'));
  let adapter = null;
  let currentContext = null;
  if (provider === 'github') {
    if (!repository) {
      throw new Error('GitHub analysis requires --repository or GITHUB_REPOSITORY.');
    }
    adapter = githubAdapter || createGitHubAdapter();
    if (currentEligible) {
      if (!currentRunId) {
        throw new Error('Verified current-run trust requires GITHUB_RUN_ID.');
      }
      const verifiedContext = adapter.loadRunContext({ repository, workflowId, runId: currentRunId, policy });
      const runtimeMatches = githubEnvironment.GITHUB_ACTIONS === 'true'
        && githubEnvironment.GITHUB_REPOSITORY === repository
        && String(githubEnvironment.GITHUB_RUN_ID || '') === String(currentRunId)
        && githubEnvironment.GITHUB_EVENT_NAME === verifiedContext.eventName
        && githubEnvironment.GITHUB_REF === verifiedContext.ref;
      if (!runtimeMatches) {
        throw new Error('The GitHub Actions environment does not match the API-verified current run.');
      }
      currentContext = verifiedContext;
    }
  } else if (provider !== 'filesystem') {
    throw new Error(`Unsupported governance provider: ${provider}.`);
  }
  const current = readGovernanceDirectory({
    root,
    input,
    policy,
    validator,
    trustReports: currentContext !== null,
    trustHistory: false,
    contextOverride: currentContext,
  });
  let remote = { reports: [], histories: [], invalidInputs: [], runs: [], discarded: [] };
  if (adapter) {
    remote = adapter.loadHistory({
      root,
      repository,
      workflowId,
      downloadDirectory: 'coverage/test-governance/downloads',
      policy,
      validator,
      currentRunId,
    });
  }
  const reports = [...current.reports, ...remote.reports];
  const invalidInputs = [...current.invalidInputs, ...remote.invalidInputs];
  const history = buildHistory({
    reports,
    histories: remote.histories,
    policy,
    generatedAt,
    discarded: [
      { reason: 'invalid-input', count: invalidInputs.length },
      ...(remote.discarded || []),
    ],
  });
  validator.validate('history', history);
  const analysis = analyzeGovernance({
    reports,
    history,
    baseline,
    policy,
    generatedAt,
    invalidInputs,
  });
  validator.validate('analysis', analysis);
  writeJsonAtomic(root, historyOutput, history);
  writeJsonAtomic(root, output, analysis);
  writeTextAtomic(root, markdownOutput, renderAnalysisMarkdown(analysis));
  return { history, analysis, remoteRuns: remote.runs };
}

function main() {
  if (!['analyze', undefined].includes(process.argv[2])) {
    throw new Error('Usage: node scripts/test-governance/cli.mjs analyze [--provider=filesystem|github] [--input=<directory>] [--output=<path>] [--history-output=<path>] [--markdown=<path>].');
  }
  const result = runGovernanceAnalysis({
    provider: optionValue('provider', 'filesystem'),
    input: optionValue('input', 'coverage/test-time'),
    output: optionValue('output', 'coverage/test-governance/analysis.json'),
    historyOutput: optionValue('history-output', 'coverage/test-governance/history.json'),
    markdownOutput: optionValue('markdown', 'coverage/test-governance/brief.md'),
    repository: optionValue('repository', process.env.GITHUB_REPOSITORY || null),
    workflowId: optionValue('workflow-id', 'test-governance.yml'),
  });
  console.log(`[test-governance] ${result.analysis.dataQuality.validReports} valid report(s), ${result.analysis.dataQuality.invalidReports} rejected input(s).`);
  console.log(`[test-governance] ${result.analysis.baselineSuggestions.length} baseline suggestion(s), ${result.analysis.shardRecommendations.length} advisory shard recommendation(s).`);
  console.log('[test-governance] report-only analysis complete; no configuration or test selection was changed.');
  if (result.analysis.dataQuality.validReports === 0 && result.history.observations.length === 0) {
    process.exitCode = 2;
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    main();
  } catch (error) {
    console.error(`[test-governance] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
