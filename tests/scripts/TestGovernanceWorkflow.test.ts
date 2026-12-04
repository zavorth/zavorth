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
  needs?: string | string[];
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

const ci = readWorkflow('ci.yml') as unknown as {
  jobs: Record<string, { needs?: string[]; steps: Step[] }>;
};
const nightly = readWorkflow('test-governance.yml');

describe('test governance workflows', () => {
  it('keeps the pull-request CI focused on the build and test lanes', () => {
    expect(Object.keys(ci.jobs)).toEqual(expect.arrayContaining([
      'build',
      'test-core',
      'monorepo-suite',
      'test-surfaces',
      'test-platform',
      'release-check',
    ]));
    expect(ci.jobs['release-check'].needs).toEqual(
      expect.arrayContaining(['test-core', 'test-surfaces', 'test-platform']),
    );
  });

  it('schedules a full nightly run with budgets and retained evidence', () => {
    expect(nightly.on.schedule).toHaveLength(1);
    expect(nightly.on.workflow_dispatch).toBeDefined();
    expect(nightly.concurrency?.['cancel-in-progress']).toBe(false);
    expect(nightly.env?.ZAVORTH_JEST_REPORT_DIR).toBe('coverage/test-time');
    expect(nightly.jobs['nightly-suite']['timeout-minutes']).toBe(240);

    const steps = nightly.jobs['nightly-suite'].steps;
    expect(steps.some((step) => step.run === 'node scripts/check-flaky-test-registry.mjs')).toBe(true);
    expect(steps.some((step) => step.run === 'node scripts/audit-jest-group-coverage.mjs')).toBe(true);
    expect(steps.some((step) => step.run === 'npm run test:ci --silent -- --timeout-ms=600000')).toBe(true);
    expect(steps.some((step) => (
      step.run === 'node scripts/test-time-ratchet.mjs --report=coverage/test-time/jest-groups.json'
    ))).toBe(true);
    expect(steps.some((step) => step.run?.includes('scripts/test-metrics.mjs'))).toBe(true);
    expect(steps.some((step) => step.with?.['retention-days'] === 90)).toBe(true);
  });

  it('keeps the nightly governance additive instead of replacing the release gate', () => {
    const releaseRuns = ci.jobs['release-check'].steps.map((step) => step.run || '').join('\n');
    expect(releaseRuns).not.toContain('test-metrics');
    expect(releaseRuns).not.toContain('test-time-ratchet');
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
