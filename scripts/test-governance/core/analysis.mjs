import { boundedDiscards, boundedText } from './limits.mjs';
import { budgetForGroup, buildBaselineSuggestions, buildShardRecommendations } from './recommendations.mjs';

function finding(id, severity, summary, facts, evidence, nextChecks, proposedActions = [], hypothesis = null, confidence = 'high') {
  return {
    id: boundedText(id, 100),
    severity,
    confidence,
    summary: boundedText(summary, 1000),
    facts: facts.slice(0, 30).map((fact) => boundedText(fact, 1000)),
    hypothesis: hypothesis === null ? null : boundedText(hypothesis, 1000),
    evidence: evidence.slice(0, 30).map((item) => ({
      kind: boundedText(item.kind, 100),
      reference: boundedText(item.reference, 4096),
      observed: boundedText(item.observed, 1000),
    })),
    nextChecks: nextChecks.slice(0, 20).map((check) => boundedText(check, 1000)),
    proposedActions: proposedActions.slice(0, 20).map((action) => boundedText(action, 1000)),
  };
}

function reportFindings(reports, baseline) {
  const findings = [];
  for (const entry of reports) {
    const { report, source } = entry;
    const reference = String(source || report.context.runId || report.createdAt).slice(0, 3500);
    if (report.runState !== 'complete') {
      findings.push(finding(
        'execution.incomplete',
        'warning',
        'The execution report is a checkpoint, not a complete run.',
        [`Expected groups: ${report.scope.expectedGroupIds.length}; completed groups: ${report.groups.length}.`],
        [{ kind: 'execution-report', reference, observed: report.runState }],
        ['Inspect the original job outcome and rerun missing groups before using duration recommendations.'],
      ));
    }
    for (const group of report.groups) {
      const evidence = [{ kind: 'group', reference: `${reference}#${group.id}`, observed: `${group.status}; ${group.durationMs}ms` }];
      if (!['passed', 'skipped'].includes(group.status)) {
        findings.push(finding(
          `execution.${group.status}`,
          'error',
          `Jest group ${group.id} did not pass.`,
          [`Group ${group.id} finished as ${group.status} with exit code ${String(group.exitCode)}.`],
          evidence,
          ['Open the original job log for failure details; sanitized history intentionally contains no stack traces.', 'Rerun the same group and SHA after reviewing the failure.'],
          ['Investigate the product or test failure; do not quarantine or retry automatically.'],
          'The timing/status artifact cannot establish the root cause.',
        ));
      }
      const budgetSeconds = budgetForGroup(baseline, group.id, group.lane, report.selection.shard);
      if (budgetSeconds !== null && group.status === 'passed' && group.durationMs / 1000 > budgetSeconds) {
        findings.push(finding(
          'time-budget.exceeded',
          'error',
          `Jest group ${group.id} exceeded its declared wall-clock budget.`,
          [`Measured ${Math.round(group.durationMs / 1000)}s against a ${budgetSeconds}s budget.`],
          evidence,
          ['Compare trusted durations and inspect per-file profiles before changing ownership or budgets.'],
          ['Review the generated baseline or shard suggestion; no configuration was changed.'],
        ));
      }
    }
  }
  return findings;
}

function statusFindings(history) {
  const groups = new Map();
  for (const observation of history.observations.filter((entry) => entry.trusted)) {
    const key = `${observation.identity.groupId}:${observation.identity.shard?.index || 1}/${observation.identity.shard?.count || 1}`;
    const entries = groups.get(key) || [];
    entries.push(observation);
    groups.set(key, entries);
  }
  const findings = [];
  for (const entries of groups.values()) {
    entries.sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.identityHash.localeCompare(right.identityHash));
    let previousRun = null;
    for (const observation of entries) {
      const runKey = `${observation.identity.repository}:${observation.identity.runId}`;
      if (previousRun && previousRun.runKey !== runKey && previousRun.observation.status !== observation.status) {
        findings.push(finding(
          'status.transition',
          'warning',
          `Trusted status changed for ${observation.identity.groupId}.`,
          [`Status changed from ${previousRun.observation.status} to ${observation.status} between distinct runs.`],
          [
            { kind: 'previous-observation', reference: previousRun.observation.identityHash, observed: previousRun.observation.status },
            { kind: 'current-observation', reference: observation.identityHash, observed: observation.status },
          ],
          ['Inspect both original runs and reproduce the transition before classifying flakiness.'],
          [],
          'A single status transition is insufficient evidence of flakiness.',
          'medium',
        ));
      }
      if (!previousRun || previousRun.runKey !== runKey) {
        previousRun = { runKey, observation };
      }
    }
  }
  return findings;
}

export function analyzeGovernance({
  reports = [],
  history,
  baseline,
  policy,
  generatedAt,
  invalidInputs = [],
}) {
  const baselineResult = buildBaselineSuggestions(history, baseline, policy, generatedAt);
  const shardResult = buildShardRecommendations(history, policy);
  const findings = [
    ...reportFindings(reports, baseline),
    ...statusFindings(history),
    ...history.conflicts.map((conflict) => finding(
      'history.identity-conflict',
      'warning',
      'Conflicting content was excluded from governance recommendations.',
      [`Identity ${conflict.identityHash} has ${conflict.contentHashes.length} content versions.`],
      [{ kind: 'history-conflict', reference: conflict.identityHash, observed: conflict.contentHashes.join(',') }],
      ['Inspect the original run attempts and artifact producer before reusing this identity.'],
    )),
    ...invalidInputs.map((input) => finding(
      'input.rejected',
      'warning',
      'An input artifact was rejected and did not contribute evidence.',
      [input.reason],
      [{ kind: 'invalid-input', reference: input.reference, observed: input.reason }],
      ['Correct or regenerate the artifact using a supported schema and bounded sanitized output.'],
    )),
  ];
  if (history.observations.length === 0) {
    findings.push(finding(
      'history.insufficient-data',
      'info',
      'No usable historical group observations are available.',
      ['No valid, non-conflicting observations survived ingestion and retention.'],
      [{ kind: 'history', reference: 'observations', observed: '0' }],
      ['Run the workflow on a trusted main-branch event or provide valid local reports for informational analysis.'],
    ));
  }
  const untrustedObservations = history.observations.filter((entry) => !entry.trusted).length;
  if (untrustedObservations > 0) {
    findings.push(finding(
      'history.untrusted-evidence',
      'info',
      'Local or otherwise untrusted observations are excluded from durable recommendations.',
      [`${untrustedObservations} observation(s) are informational only.`],
      [{ kind: 'history', reference: 'observations', observed: String(untrustedObservations) }],
      ['Use trusted main-branch GitHub artifacts for baseline and shard decisions.'],
    ));
  }
  const severityRank = { error: 0, warning: 1, info: 2 };
  findings.sort((left, right) => (
    severityRank[left.severity] - severityRank[right.severity]
    || left.id.localeCompare(right.id)
    || left.summary.localeCompare(right.summary)
    || JSON.stringify(left.evidence).localeCompare(JSON.stringify(right.evidence))
  ));
  const trustedObservations = history.observations.length - untrustedObservations;
  const insufficientEvidence = [...new Set([
    ...baselineResult.insufficientEvidence,
    ...shardResult.insufficientEvidence,
    ...(trustedObservations === 0 ? ['recommendations: no trusted observations'] : []),
  ].map((reason) => boundedText(reason, 1000)))].sort();
  const outputDiscards = [
    ...history.discarded,
    ...baselineResult.discarded,
    ...shardResult.discarded,
  ];
  if (findings.length > policy.limits.maxFindings) {
    outputDiscards.push({ reason: 'finding-limit', count: findings.length - policy.limits.maxFindings });
    findings.splice(policy.limits.maxFindings);
  }
  let retainedInsufficientEvidence = insufficientEvidence;
  if (insufficientEvidence.length > policy.limits.maxInsufficientEvidence) {
    outputDiscards.push({
      reason: 'insufficient-evidence-limit',
      count: insufficientEvidence.length - policy.limits.maxInsufficientEvidence,
    });
    retainedInsufficientEvidence = insufficientEvidence.slice(0, policy.limits.maxInsufficientEvidence);
  }
  return {
    schemaVersion: 1,
    kind: 'test-governance.analysis',
    generatedAt,
    mode: 'report-only',
    appliedChanges: false,
    requiresHumanApproval: true,
    findings,
    baselineSuggestions: baselineResult.suggestions,
    shardRecommendations: shardResult.recommendations,
    dataQuality: {
      validReports: reports.length,
      invalidReports: invalidInputs.length,
      trustedObservations,
      untrustedObservations,
      conflicts: history.conflicts.length,
      insufficientEvidence: retainedInsufficientEvidence,
      discarded: boundedDiscards(outputDiscards, policy.limits.maxDiscardReasons),
    },
  };
}
