import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { readGovernanceDirectory, resolveInside } from './filesystem.mjs';

const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const WORKFLOW_PATTERN = /^[A-Za-z0-9_.-]+$/;
const ARTIFACT_NAMES = ['nightly-test-history', 'nightly-test-metrics'];

function assertRepository(repository) {
  if (!REPOSITORY_PATTERN.test(repository || '')) {
    throw new Error('A GitHub repository in owner/name form is required.');
  }
}

function assertWorkflow(workflowId) {
  if (!WORKFLOW_PATTERN.test(workflowId)) {
    throw new Error('Invalid GitHub workflow identifier.');
  }
}

function runGh(args, { encoding = 'utf8' } = {}) {
  const result = spawnSync('gh', args, {
    encoding,
    maxBuffer: 20 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    const detail = result.error?.message || `gh exit ${result.status}`;
    throw new Error(`GitHub read-only operation failed: ${detail}`);
  }
  return result.stdout;
}

function isTrustedRunIdentity(run, policy) {
  return policy.trust.events.includes(run?.event)
    && run?.head_branch === policy.trust.branch
    && Number.isSafeInteger(Number(run?.id))
    && Number(run.id) > 0;
}

export function isTrustedRun(run, policy) {
  return isTrustedRunIdentity(run, policy)
    && run?.status === 'completed'
    && run?.conclusion === 'success';
}

function createDiscardCounter() {
  const counts = new Map();
  return {
    add(reason, count = 1) {
      if (count > 0) {
        counts.set(reason, (counts.get(reason) || 0) + count);
      }
    },
    values() {
      return [...counts.entries()]
        .map(([reason, count]) => ({ reason, count }))
        .sort((left, right) => left.reason.localeCompare(right.reason));
    },
  };
}

function artifactForRun(artifacts, policy, discarded) {
  const candidates = artifacts.filter((artifact) => ARTIFACT_NAMES.includes(artifact.name));
  if (candidates.length === 0) {
    discarded.add('artifact-missing');
    return null;
  }
  const eligible = [];
  for (const artifact of candidates) {
    if (artifact.expired === true) {
      discarded.add('artifact-expired');
      continue;
    }
    if (!Number.isSafeInteger(Number(artifact.id)) || Number(artifact.id) <= 0) {
      discarded.add('artifact-invalid');
      continue;
    }
    const size = Number(artifact.size_in_bytes || 0);
    if (!Number.isSafeInteger(size) || size < 0) {
      discarded.add('artifact-invalid');
      continue;
    }
    if (size > policy.limits.maxHistoryBytes) {
      discarded.add('artifact-oversized');
      continue;
    }
    eligible.push(artifact);
  }
  eligible.sort((left, right) => (
    ARTIFACT_NAMES.indexOf(left.name) - ARTIFACT_NAMES.indexOf(right.name)
    || Number(right.id) - Number(left.id)
  ));
  return eligible[0] || null;
}

function verifiedRunContext(run, repository, workflowId) {
  return {
    provider: 'github',
    repository,
    workflow: run.name || 'Test Governance',
    workflowId,
    runId: String(run.id),
    runAttempt: String(run.run_attempt || 1),
    jobAttempt: '1',
    eventName: run.event,
    ref: `refs/heads/${run.head_branch}`,
    sha: run.head_sha || null,
  };
}

export function createGitHubAdapter({
  execute = runGh,
  readDirectory = readGovernanceDirectory,
} = {}) {
  function api(endpoint) {
    if (!/^repos\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/actions\/[A-Za-z0-9_/?=&%.-]+$/.test(endpoint)) {
      throw new Error('Rejected an unexpected GitHub API endpoint.');
    }
    const output = execute(['api', '--method', 'GET', endpoint]);
    return JSON.parse(output);
  }

  return {
    loadRunContext({ repository, workflowId = 'test-governance.yml', runId, policy }) {
      assertRepository(repository);
      assertWorkflow(workflowId);
      if (!Number.isSafeInteger(Number(runId)) || Number(runId) <= 0) {
        throw new Error('A positive GitHub run ID is required for current-run verification.');
      }
      const run = api(`repos/${repository}/actions/runs/${runId}`);
      if (String(run.id) !== String(runId) || !isTrustedRunIdentity(run, policy)) {
        throw new Error('The current GitHub run identity is not eligible for trusted history.');
      }
      if (run.path && run.path !== `.github/workflows/${workflowId}`) {
        throw new Error('The current GitHub run belongs to an unexpected workflow.');
      }
      if (run.status === 'completed' && run.conclusion !== 'success') {
        throw new Error('A completed unsuccessful GitHub run cannot produce trusted history.');
      }
      return verifiedRunContext(run, repository, workflowId);
    },

    loadHistory({ root, repository, workflowId = 'test-governance.yml', downloadDirectory, policy, validator, currentRunId = null }) {
      assertRepository(repository);
      assertWorkflow(workflowId);
      const endpoint = `repos/${repository}/actions/runs?workflow_id=${encodeURIComponent(workflowId)}&branch=${policy.trust.branch}&status=completed&per_page=90`;
      const response = api(endpoint);
      const discarded = createDiscardCounter();
      const candidates = [];
      for (const run of Array.isArray(response.workflow_runs) ? response.workflow_runs : []) {
        if (String(run.id) === String(currentRunId || '')) {
          discarded.add('current-run-excluded');
          continue;
        }
        if (!isTrustedRun(run, policy)) {
          discarded.add('run-not-trusted-success');
          continue;
        }
        candidates.push(run);
      }
      candidates.sort((left, right) => String(right.created_at).localeCompare(String(left.created_at)) || Number(right.id) - Number(left.id));
      discarded.add('run-limit', candidates.length - policy.limits.maxRuns);
      const runs = candidates.slice(0, policy.limits.maxRuns);
      const reports = [];
      const histories = [];
      const invalidInputs = [];
      const loadedRuns = [];
      for (const run of runs) {
        const artifactsResponse = api(`repos/${repository}/actions/runs/${run.id}/artifacts?per_page=100`);
        const artifact = artifactForRun(
          Array.isArray(artifactsResponse.artifacts) ? artifactsResponse.artifacts : [],
          policy,
          discarded,
        );
        if (!artifact) {
          continue;
        }
        const directory = resolveInside(root, path.join(downloadDirectory, String(run.id), artifact.name));
        fs.mkdirSync(directory, { recursive: true });
        execute([
          'run', 'download', String(run.id),
          '--repo', repository,
          '--name', artifact.name,
          '--dir', directory,
        ]);
        const relativeDirectory = path.relative(root, directory).replace(/\\/g, '/');
        const loaded = readDirectory({
          root,
          input: relativeDirectory,
          policy,
          validator,
          trustReports: true,
          trustHistory: true,
          contextOverride: verifiedRunContext(run, repository, workflowId),
        });
        reports.push(...loaded.reports);
        histories.push(...loaded.histories);
        invalidInputs.push(...loaded.invalidInputs);
        loadedRuns.push({ runId: String(run.id), runAttempt: String(run.run_attempt || 1), artifact: artifact.name });
      }
      return { reports, histories, invalidInputs, runs: loadedRuns, discarded: discarded.values() };
    },
  };
}
