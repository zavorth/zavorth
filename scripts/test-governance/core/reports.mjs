import { parseShard, sha256 } from './canonical.mjs';

function nullable(value) {
  return value === undefined || value === null || value === '' ? null : String(value);
}

function legacyContext(context = {}) {
  const provider = context.provider === 'github' ? 'github' : 'filesystem';
  return {
    provider,
    repository: nullable(context.repository),
    workflow: nullable(context.workflow),
    workflowId: nullable(context.workflowId),
    runId: nullable(context.runId),
    runAttempt: nullable(context.runAttempt),
    job: nullable(context.job),
    jobId: nullable(context.jobId),
    jobAttempt: nullable(context.jobAttempt),
    eventName: nullable(context.eventName),
    ref: nullable(context.ref),
    sha: nullable(context.sha),
  };
}

function normalizeLegacyReport(input) {
  if (!input || !Array.isArray(input.groups) || !Number.isFinite(input.totalDurationMs)) {
    throw new Error('Legacy execution report requires groups and totalDurationMs.');
  }
  const selection = input.selection || {};
  const groups = input.groups.map((group) => ({
    id: group.id,
    lane: group.lane || 'fast',
    status: group.status,
    durationMs: group.durationMs,
    exitCode: group.status === 'passed' || group.status === 'skipped' ? 0 : 1,
    signal: null,
  }));
  return {
    schemaVersion: 2,
    kind: 'test-governance.execution-report',
    producer: { name: 'run-jest-ci-groups', version: '2.0.0' },
    createdAt: input.createdAt,
    context: legacyContext(input.context),
    selection: {
      mode: selection.mode || 'full',
      requestedBase: nullable(selection.requestedBase),
      resolvedBase: nullable(selection.resolvedBase),
      fallbackReason: nullable(selection.fallbackReason),
      shard: nullable(selection.shard),
    },
    scope: { expectedGroupIds: groups.map((group) => group.id) },
    runState: 'complete',
    totalDurationMs: input.totalDurationMs,
    groups,
    files: [],
  };
}

function assertReportSemantics(report) {
  parseShard(report.selection.shard);
  const groupIds = new Set(report.groups.map((group) => group.id));
  if (groupIds.size !== report.groups.length) {
    throw new Error('Execution report contains duplicate group results.');
  }
  const expected = new Set(report.scope.expectedGroupIds);
  if (report.runState === 'complete' && (expected.size !== groupIds.size || [...expected].some((id) => !groupIds.has(id)))) {
    throw new Error('A complete execution report must contain every expected group exactly once.');
  }
  const fileKeys = new Set();
  for (const file of report.files) {
    if (!groupIds.has(file.groupId)) {
      throw new Error(`File metrics reference an unknown or unfinished group: ${file.groupId}.`);
    }
    const key = `${file.groupId}\u0000${file.path}`;
    if (fileKeys.has(key)) {
      throw new Error(`Duplicate file metrics for ${file.groupId}: ${file.path}.`);
    }
    fileKeys.add(key);
    const counts = file.testCounts;
    if (counts.passed + counts.failed + counts.pending + counts.todo !== counts.total) {
      throw new Error(`Inconsistent test counts for ${file.path}.`);
    }
  }
}

export function normalizeExecutionReport(input, {
  validate,
  source = null,
  trusted = false,
  contextOverride = null,
} = {}) {
  if (!input || (input.schemaVersion !== 1 && input.schemaVersion !== 2)) {
    throw new Error(`Unsupported execution report schemaVersion: ${String(input?.schemaVersion)}.`);
  }
  if (input.schemaVersion === 2 && input.kind !== 'test-governance.execution-report') {
    throw new Error('Execution report v2 has an unknown kind.');
  }
  const normalized = input.schemaVersion === 1 ? normalizeLegacyReport(input) : input;
  const report = contextOverride
    ? { ...normalized, context: { ...normalized.context, ...contextOverride } }
    : normalized;
  if (typeof validate !== 'function') {
    throw new Error('An execution-report validator is required.');
  }
  validate('executionReport', report);
  assertReportSemantics(report);
  return { report, source, trusted };
}

export function isTrustedReport(report, policy) {
  const context = report.context;
  return context.provider === 'github'
    && context.repository !== null
    && context.runId !== null
    && policy.trust.events.includes(context.eventName)
    && context.ref === `refs/heads/${policy.trust.branch}`;
}

export function hasCompleteExpectedScope(report) {
  const actual = new Set(report.groups.map((group) => group.id));
  return report.scope.expectedGroupIds.length === actual.size
    && report.scope.expectedGroupIds.every((id) => actual.has(id));
}

export function observationIdentity(report, group, source) {
  const context = report.context;
  const localFallback = sha256({
    createdAt: report.createdAt,
    workflow: context.workflow,
    sha: context.sha,
    source: context.provider === 'filesystem' ? null : source,
  }).slice(0, 24);
  const identity = {
    provider: context.provider,
    repository: context.repository,
    workflowId: context.workflowId || context.workflow,
    runId: context.runId || localFallback,
    runAttempt: context.runAttempt || '1',
    jobId: context.jobId || context.job || 'local',
    jobAttempt: context.jobAttempt || '1',
    groupId: group.id,
    shard: parseShard(report.selection.shard),
  };
  return { identity, identityHash: sha256(identity) };
}

export function createObservation(entry, policy) {
  const { report, source } = entry;
  const trusted = entry.trusted === true && isTrustedReport(report, policy);
  return report.groups.map((group) => {
    const { identity, identityHash } = observationIdentity(report, group, source);
    const measurement = {
      group,
      selection: report.selection,
      expectedScopeComplete: hasCompleteExpectedScope(report),
      runState: report.runState,
      trusted,
    };
    return {
      identity,
      identityHash,
      contentHash: sha256(measurement),
      createdAt: report.createdAt,
      lane: group.lane,
      status: group.status,
      durationMs: group.durationMs,
      selectionMode: report.selection.mode,
      runState: report.runState,
      expectedScopeComplete: hasCompleteExpectedScope(report),
      trusted,
    };
  });
}
