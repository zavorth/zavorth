import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Test time ratchet
 *
 * Fails when a Jest group exceeds its declared wall-clock budget. Fast groups
 * use the default or per-group fast budget; slow groups are checked only when a
 * full or sharded budget is explicitly configured. Fast budgets are refreshed
 * from a complete, unsharded report via --update-baseline.
 *
 * Input is the JSON report emitted by scripts/run-jest-ci-groups.mjs --report.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baselinePath = path.join(repoRoot, 'config', 'test-time-ratchet.json');

const BASELINE_MARGIN = 1.25;

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function budgetForGroup(baseline, groupId, lane, shard) {
  if (lane === 'slow') {
    const overrides = (shard ? baseline.shardBudgetSeconds : baseline.slowBudgetSeconds) || {};
    return Object.prototype.hasOwnProperty.call(overrides, groupId) ? overrides[groupId] : null;
  }

  const overrides = baseline.fastBudgetSeconds || {};
  if (Object.prototype.hasOwnProperty.call(overrides, groupId)) {
    return overrides[groupId];
  }
  return baseline.defaultFastBudgetSeconds;
}

/**
 * Pure comparison between a measured report and the declared budgets.
 * Returns the budgeted groups whose measured seconds exceed their budget.
 */
export function evaluateTimeRatchet(report, baseline) {
  const groups = Array.isArray(report.groups) ? report.groups : [];
  return groups
    .map((group) => ({
      id: group.id,
      measuredSeconds: Math.round(group.durationMs / 1000),
      budgetSeconds: budgetForGroup(baseline, group.id, group.lane, report.selection?.shard),
    }))
    .filter((entry) => entry.budgetSeconds !== null && entry.measuredSeconds > entry.budgetSeconds);
}

/**
 * Builds a baseline from a measured report, adding headroom so ordinary machine
 * variance does not turn the gate red. Only fast groups get a budget entry.
 */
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

function main() {
  const args = process.argv.slice(2);
  const reportArg = args.find((arg) => arg.startsWith('--report='));
  const updateBaseline = args.includes('--update-baseline');

  if (!reportArg) {
    console.error('Usage: node scripts/test-time-ratchet.mjs --report=<path> [--update-baseline]');
    console.error('Generate the report with: node scripts/run-jest-ci-groups.mjs --fast --report=<path>');
    process.exit(1);
  }

  const reportPath = path.resolve(repoRoot, reportArg.slice('--report='.length));
  if (!fs.existsSync(reportPath)) {
    console.error(`Report not found: ${reportArg}`);
    process.exit(1);
  }
  const report = readJson(reportPath);

  if (updateBaseline) {
    if (report.selection?.shard || (report.selection?.mode && report.selection.mode !== 'full')) {
      console.error('Fast budgets can only be refreshed from a complete, unsharded report.');
      process.exit(1);
    }
    const baseline = fs.existsSync(baselinePath) ? readJson(baselinePath) : null;
    const next = buildBaselineFromReport(report, baseline);
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    fs.writeFileSync(baselinePath, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`[test-time-ratchet] baseline updated for ${Object.keys(next.fastBudgetSeconds).length} fast group(s).`);
    return;
  }

  if (!fs.existsSync(baselinePath)) {
    console.error('Missing baseline at config/test-time-ratchet.json.');
    console.error('Run: node scripts/test-time-ratchet.mjs --report=<path> --update-baseline');
    process.exit(1);
  }

  const baseline = readJson(baselinePath);
  const violations = evaluateTimeRatchet(report, baseline);

  console.log('======================================================');
  console.log('   ZAVORTH TEST TIME RATCHET (declared budgets)');
  console.log('======================================================');
  const groups = Array.isArray(report.groups) ? report.groups : [];
  for (const group of groups) {
    const measuredSeconds = Math.round(group.durationMs / 1000);
    const budgetSeconds = budgetForGroup(baseline, group.id, group.lane, report.selection?.shard);
    if (budgetSeconds === null) continue;
    const status = measuredSeconds > budgetSeconds ? '[OVER]' : '[OK]';
    console.log(`  ${status.padEnd(7, ' ')} ${group.id.padEnd(22, ' ')} ${measuredSeconds}s / budget ${budgetSeconds}s`);
  }

  if (violations.length > 0) {
    console.error(`\n[test-time-ratchet] FAIL: ${violations.length} group(s) exceeded their declared budget: ${violations.map((v) => v.id).join(', ')}`);
    console.error('Move slow tests to the slow lane, split the group, or refresh budgets with --update-baseline if the growth is expected.');
    process.exit(1);
  }
  console.log('\n[test-time-ratchet] PASS: all measured groups are within their declared time budgets.');
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main();
}
