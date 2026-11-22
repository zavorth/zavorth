import path from 'node:path';
import { normalizeExecutionReport } from './core/reports.mjs';
import { loadGovernanceValidator } from './schemas.mjs';

function nullable(value) {
  return value === undefined || value === null || value === '' ? null : String(value);
}

function workflowId(env) {
  if (env.GITHUB_WORKFLOW_ID) {
    return String(env.GITHUB_WORKFLOW_ID);
  }
  const reference = String(env.GITHUB_WORKFLOW_REF || '');
  const match = /\/([^/]+)@[^/]+$/.exec(reference);
  return match ? match[1] : null;
}

export function executionContext(env = process.env) {
  const provider = env.GITHUB_ACTIONS === 'true' ? 'github' : 'filesystem';
  return {
    provider,
    repository: nullable(env.GITHUB_REPOSITORY),
    workflow: nullable(env.GITHUB_WORKFLOW),
    workflowId: workflowId(env),
    runId: nullable(env.GITHUB_RUN_ID),
    runAttempt: nullable(env.GITHUB_RUN_ATTEMPT),
    job: nullable(env.GITHUB_JOB),
    jobId: nullable(env.GITHUB_JOB),
    jobAttempt: nullable(env.GITHUB_JOB_ATTEMPT),
    eventName: nullable(env.GITHUB_EVENT_NAME),
    ref: nullable(env.GITHUB_REF),
    sha: nullable(env.GITHUB_SHA),
  };
}

export function createExecutionReport({
  expectedGroups,
  results,
  files,
  selection,
  totalDurationMs,
  runState,
  createdAt,
  env,
  validate = loadGovernanceValidator().validate,
}) {
  const groupById = new Map(expectedGroups.map((group) => [group.id, group]));
  const report = {
    schemaVersion: 2,
    kind: 'test-governance.execution-report',
    producer: { name: 'run-jest-ci-groups', version: '2.0.0' },
    createdAt,
    context: executionContext(env),
    selection,
    scope: { expectedGroupIds: expectedGroups.map((group) => group.id) },
    runState,
    totalDurationMs,
    groups: results.map((result) => ({
      id: result.id,
      lane: groupById.get(result.id)?.lane || (result.lane === 'slow' ? 'slow' : 'fast'),
      status: result.status,
      durationMs: result.durationMs,
      exitCode: result.code,
      signal: nullable(result.signal),
    })),
    files,
  };
  normalizeExecutionReport(report, { validate });
  return report;
}

export function readSanitizedFileMetrics(filePath, groupId, projectRoot, fs) {
  if (!fs.existsSync(filePath)) {
    return [];
  }
  const input = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (input?.kind !== 'test-governance.jest-files' || input.schemaVersion !== 1 || !Array.isArray(input.files)) {
    throw new Error(`Invalid sanitized Jest metrics for ${groupId}.`);
  }
  return input.files.map((file) => {
    const absolutePath = path.resolve(projectRoot, file.path);
    const relativePath = path.relative(projectRoot, absolutePath).replace(/\\/g, '/');
    if (relativePath.startsWith('../') || path.isAbsolute(relativePath)) {
      throw new Error(`Jest metrics path escapes the repository for ${groupId}.`);
    }
    return {
      groupId,
      path: relativePath,
      status: file.status,
      durationMs: file.durationMs,
      testCounts: {
        total: file.testCounts.total,
        passed: file.testCounts.passed,
        failed: file.testCounts.failed,
        pending: file.testCounts.pending,
        todo: file.testCounts.todo,
      },
    };
  });
}
