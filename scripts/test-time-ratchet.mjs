#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { analyzeGovernance } from './test-governance/core/analysis.mjs';
import { buildHistory } from './test-governance/core/history.mjs';
import { normalizeExecutionReport } from './test-governance/core/reports.mjs';
import { budgetForGroup } from './test-governance/core/recommendations.mjs';
import { readJsonBounded, writeJsonAtomic } from './test-governance/adapters/filesystem.mjs';
import { governanceRoot, loadGovernanceValidator, readGovernanceConfig } from './test-governance/schemas.mjs';

const repoRoot = governanceRoot;
const baselinePath = 'config/test-time-ratchet.json';

export function evaluateTimeRatchet(report, baseline) {
  const groups = Array.isArray(report.groups) ? report.groups : [];
  return groups
    .map((group) => {
      if (!Number.isFinite(group.durationMs) || group.durationMs < 0 || group.durationMs > 86_400_000) {
        throw new Error(`Invalid duration for Jest group ${String(group.id)}.`);
      }
      const budgetSeconds = budgetForGroup(baseline, group.id, group.lane, report.selection?.shard);
      if (budgetSeconds !== null && (!Number.isFinite(budgetSeconds) || budgetSeconds < 0)) {
        throw new Error(`Invalid budget for Jest group ${String(group.id)}.`);
      }
      return {
        id: group.id,
        measuredSeconds: Math.round(group.durationMs / 1000),
        budgetSeconds,
      };
    })
    .filter((entry) => entry.budgetSeconds !== null && entry.measuredSeconds > entry.budgetSeconds);
}

/** Rebuild fast-lane budgets from a report with headroom so ordinary variance does not turn the gate red. Only fast groups get a budget entry. */
const BASELINE_MARGIN = 1.25;

export function buildBaselineFromReport(report, baseline) {
  const groups = Array.isArray(report.groups) ? report.groups : [];
  const fastBudgetSeconds = {};
  for (const group of groups) {
    if (group.lane !== 'fast') continue;
    const measuredSeconds = group.durationMs / 1000;
    fastBudgetSeconds[group.id] = Math.max(1, Math.ceil((measuredSeconds * BASELINE_MARGIN) / 30) * 30);
  }
  return {
    ...baseline,
    defaultFastBudgetSeconds: baseline?.defaultFastBudgetSeconds ?? 300,
    fastBudgetSeconds,
  };
}

export function suggestBaselineWithoutMutation(entries, { baseline, policy, generatedAt }) {
  const history = buildHistory({ reports: entries, policy, generatedAt });
  return analyzeGovernance({ history, baseline, policy, generatedAt });
}

function optionValue(name) {
  const prefix = `--${name}=`;
  const argument = process.argv.find((arg) => arg.startsWith(prefix));
  return argument ? argument.slice(prefix.length) : null;
}

function main() {
  const args = process.argv.slice(2);
  const reportArg = optionValue('report');
  const updateBaseline = args.includes('--update-baseline');
  if (!reportArg) {
    console.error('Usage: node scripts/test-time-ratchet.mjs --report=<path> [--update-baseline] [--suggestion-output=<path>]');
    console.error('--update-baseline is advisory and never modifies config/test-time-ratchet.json.');
    process.exit(1);
  }
  const validator = loadGovernanceValidator();
  const policy = readGovernanceConfig('config/test-governance/policy.json', 'policy', validator);
  const input = readJsonBounded(repoRoot, reportArg, policy.limits.maxReportBytes);
  const entry = normalizeExecutionReport(input, {
    validate: validator.validate,
    source: reportArg,
    trusted: false,
    allowReportTrust: false,
  });
  const report = entry.report;
  const baseline = readJsonBounded(repoRoot, baselinePath, policy.limits.maxReportBytes);

  if (updateBaseline) {
    const analysis = suggestBaselineWithoutMutation([entry], {
      baseline,
      policy,
      generatedAt: new Date().toISOString(),
    });
    validator.validate('analysis', analysis);
    const output = optionValue('suggestion-output') || 'coverage/test-time-baseline-suggestion.json';
    writeJsonAtomic(repoRoot, output, analysis);
    console.log(`[test-time-ratchet] advisory analysis written to ${output}; no configuration was changed.`);
    console.log(`[test-time-ratchet] ${analysis.baselineSuggestions.length} eligible suggestion(s); trusted cross-run samples are required.`);
    return;
  }

  const violations = evaluateTimeRatchet(report, baseline);
  console.log('======================================================');
  console.log('   ZAVORTH TEST TIME RATCHET (declared budgets)');
  console.log('======================================================');
  for (const group of report.groups) {
    const measuredSeconds = Math.round(group.durationMs / 1000);
    const budgetSeconds = budgetForGroup(baseline, group.id, group.lane, report.selection.shard);
    if (budgetSeconds === null) continue;
    const status = measuredSeconds > budgetSeconds ? '[OVER]' : '[OK]';
    console.log(`  ${status.padEnd(7, ' ')} ${group.id.padEnd(22, ' ')} ${measuredSeconds}s / budget ${budgetSeconds}s`);
  }
  if (violations.length > 0) {
    console.error(`\n[test-time-ratchet] FAIL: ${violations.length} group(s) exceeded their declared budget: ${violations.map((violation) => violation.id).join(', ')}`);
    console.error('Review trusted nightly baseline and shard suggestions; no budget is changed automatically.');
    process.exit(1);
  }
  console.log('\n[test-time-ratchet] PASS: all measured groups are within their declared time budgets.');
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    main();
  } catch (error) {
    console.error(`[test-time-ratchet] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
