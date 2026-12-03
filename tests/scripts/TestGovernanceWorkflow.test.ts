import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

interface Step {
  name?: string;
  if?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
}

interface Job {
  'timeout-minutes': number;
  if?: string;
  steps: Step[];
}

interface Workflow {
  on: {
    schedule?: Array<{ cron: string }>;
    workflow_dispatch?: unknown;
  };
  concurrency?: { 'cancel-in-progress': boolean };
  env?: Record<string, string>;
  jobs: Record<string, Job>;
}

function readWorkflow(name: string) {
  const root = path.resolve(__dirname, '..', '..');
  return yaml.load(
    fs.readFileSync(path.join(root, '.github', 'workflows', name), 'utf8'),
  ) as Workflow;
}

const ci = readWorkflow('ci.yml');
const nightly = readWorkflow('test-governance.yml');

describe('test governance workflows', () => {
  it('runs ownership and quarantine governance before the build tests', () => {
    expect(ci.env?.ZAVORTH_JEST_REPORT_DIR).toBe('coverage/test-time');
    const runs = ci.jobs.build.steps.map((step) => step.run || '');
    expect(runs).toContain('node scripts/check-flaky-test-registry.mjs');
    expect(runs).toContain('node scripts/audit-jest-group-coverage.mjs');
  });

  it('publishes timing artifacts after every Jest job, including failures', () => {
    for (const jobId of [
      'test-core',
      'test-sharded',
      'monorepo-suite',
      'test-surfaces',
      'test-platform',
    ]) {
      expect(ci.jobs[jobId].steps.some((step) => (
        step.uses === 'actions/upload-artifact@v4'
        && step.if === 'always()'
        && String(step.with?.name).startsWith('jest-metrics-')
      ))).toBe(true);
    }
    expect(ci.jobs['test-sharded'].steps.some((step) => (
      step.run === 'node scripts/test-time-ratchet.mjs --report=coverage/test-time/${{ matrix.group }}-shard-${{ matrix.shard }}-of-2.json'
    ))).toBe(true);
  });

  it('aggregates downloaded metrics without replacing the original test gates', () => {
    const job = ci.jobs['test-metrics'];
    expect(job.if).toBe("always() && needs.build.result == 'success'");
    expect(job.steps.some((step) => (
      step.uses === 'actions/download-artifact@v4'
      && step.with?.pattern === 'jest-metrics-*'
    ))).toBe(true);
    expect(job.steps.some((step) => step.run?.includes('scripts/test-metrics.mjs'))).toBe(true);
    expect(ci.jobs['release-check'].steps.every((step) => !step.run?.includes('test-metrics'))).toBe(true);
  });

  it('schedules a full nightly run with budgets and retained evidence', () => {
    expect(nightly.on.schedule).toHaveLength(1);
    expect(nightly.on.workflow_dispatch).toBeDefined();
    expect(nightly.concurrency?.['cancel-in-progress']).toBe(false);
    expect(nightly.jobs['nightly-suite']['timeout-minutes']).toBe(240);

    const steps = nightly.jobs['nightly-suite'].steps;
    expect(steps.some((step) => step.run === 'npm run test:ci --silent -- --timeout-ms=600000')).toBe(true);
    expect(steps.some((step) => step.run?.includes('test-time-ratchet.mjs'))).toBe(true);
    expect(steps.some((step) => step.run?.includes('test-metrics.mjs'))).toBe(true);
    expect(steps.some((step) => step.with?.['retention-days'] === 90)).toBe(true);
  });

  it('keeps every new workflow step executable', () => {
    for (const workflow of [ci, nightly]) {
      for (const job of Object.values(workflow.jobs)) {
        for (const step of job.steps) {
          expect(Boolean(step.uses) !== Boolean(step.run)).toBe(true);
        }
      }
    }
  });
});
