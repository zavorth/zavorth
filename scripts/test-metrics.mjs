#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGovernanceDirectory, writeJsonAtomic } from './test-governance/adapters/filesystem.mjs';
import { governanceRoot, loadGovernanceValidator, readGovernanceConfig } from './test-governance/schemas.mjs';

const repoRoot = governanceRoot;

function comparableSelection(selection) {
  return selection.mode === 'full' || selection.mode === 'full-fallback';
}

export function summarizeTestReports(reports, generatedAt = new Date().toISOString()) {
  const rows = reports.flatMap((report) => {
    const selection = report.selection || { mode: 'full', shard: null };
    const context = report.context || {};
    return (Array.isArray(report.groups) ? report.groups : []).map((group) => ({
      groupId: group.id,
      shard: selection.shard || null,
      status: group.status,
      durationMs: Number(group.durationMs) || 0,
      runId: context.runId || null,
      runAttempt: context.runAttempt || null,
      jobId: context.jobId || context.job || null,
      createdAt: report.createdAt || null,
      source: report.source || null,
      comparable: comparableSelection(selection),
    }));
  });
  const byExecution = new Map();
  for (const row of rows.filter((entry) => entry.comparable)) {
    const key = `${row.groupId}|${row.shard || 'unsharded'}`;
    const entries = byExecution.get(key) || [];
    entries.push(row);
    byExecution.set(key, entries);
  }
  const statusTransitions = [];
  const durationTrends = [];
  for (const entries of byExecution.values()) {
    entries.sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)));
    let previous = null;
    for (const entry of entries) {
      if (previous && previous.runId !== entry.runId) {
        if (previous.status !== entry.status) {
          statusTransitions.push({
            groupId: entry.groupId,
            shard: entry.shard,
            from: { runId: previous.runId, status: previous.status },
            to: { runId: entry.runId, status: entry.status },
          });
        }
        const deltaMs = entry.durationMs - previous.durationMs;
        durationTrends.push({
          groupId: entry.groupId,
          shard: entry.shard,
          previousRunId: previous.runId,
          runId: entry.runId,
          previousDurationMs: previous.durationMs,
          durationMs: entry.durationMs,
          deltaMs,
          deltaPercent: previous.durationMs > 0 ? Math.round((deltaMs / previous.durationMs) * 1000) / 10 : null,
        });
      }
      previous = entry;
    }
  }
  return {
    schemaVersion: 1,
    generatedAt,
    totals: {
      reports: reports.length,
      groups: rows.length,
      failedGroups: rows.filter((row) => !['passed', 'skipped'].includes(row.status)).length,
      fullFallbacks: reports.filter((report) => report.selection?.mode === 'full-fallback').length,
      totalDurationMs: reports.reduce((total, report) => total + (Number(report.totalDurationMs) || 0), 0),
    },
    slowest: [...rows].sort((left, right) => right.durationMs - left.durationMs).slice(0, 20),
    statusTransitions,
    durationTrends,
  };
}

function optionValue(name) {
  const prefix = `--${name}=`;
  const argument = process.argv.find((arg) => arg.startsWith(prefix));
  return argument ? argument.slice(prefix.length) : null;
}

function readReports(input) {
  const validator = loadGovernanceValidator();
  const policy = readGovernanceConfig('config/test-governance/policy.json', 'policy', validator);
  const loaded = readGovernanceDirectory({ root: repoRoot, input, policy, validator });
  if (loaded.invalidInputs.length > 0) {
    throw new Error(`Rejected ${loaded.invalidInputs.length} invalid metrics artifact(s): ${loaded.invalidInputs.map((entry) => entry.reference).join(', ')}`);
  }
  return loaded.reports.map((entry) => ({ ...entry.report, source: entry.source }));
}

function main() {
  const input = optionValue('input') || 'artifacts/jest-metrics';
  const output = optionValue('output') || 'artifacts/test-metrics-summary.json';
  const reports = readReports(input);
  if (reports.length === 0) {
    throw new Error(`No valid execution reports found in ${input}.`);
  }
  const summary = summarizeTestReports(reports);
  writeJsonAtomic(repoRoot, output, summary);
  console.log(`[test-metrics] ${summary.totals.reports} report(s), ${summary.totals.groups} group result(s).`);
  console.log(`[test-metrics] ${summary.statusTransitions.length} status transition(s), ${summary.durationTrends.length} comparable duration trend(s).`);
  console.log(`[test-metrics] summary written to ${output}`);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    main();
  } catch (error) {
    console.error(`[test-metrics] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
