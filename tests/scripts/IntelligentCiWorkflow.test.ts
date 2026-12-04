import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

interface WorkflowStep {
  name?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
}

interface WorkflowJob {
  name?: string;
  needs?: string | string[];
  if?: string;
  steps: WorkflowStep[];
}

interface CiWorkflow {
  on: {
    pull_request?: unknown;
    push?: { branches?: string[] };
    workflow_dispatch?: unknown;
  };
  jobs: Record<string, WorkflowJob>;
}

const root = path.resolve(__dirname, '..', '..');
const workflow = yaml.load(
  fs.readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8'),
) as CiWorkflow;

function jobRuns(job: WorkflowJob): string {
  return job.steps.map((step) => step.run || '').join('\n');
}

describe('CI workflow structure', () => {
  it('runs the pull-request gate on every branch and the grouped suite on main', () => {
    expect(workflow.on.pull_request).toBeDefined();
    expect(workflow.on.push?.branches).toContain('main');
    expect(workflow.on.workflow_dispatch).toBeDefined();
    expect(workflow.jobs['monorepo-suite'].if).toContain("github.ref == 'refs/heads/main'");
  });

  it('keeps every test lane behind the build and the release gate behind the lanes', () => {
    for (const jobId of ['test-core', 'monorepo-suite', 'test-surfaces', 'test-platform']) {
      expect(workflow.jobs[jobId].needs).toBe('build');
    }
    expect(workflow.jobs['release-check'].needs).toEqual(
      expect.arrayContaining(['test-core', 'test-surfaces', 'test-platform']),
    );
  });

  it('runs each Jest group in the lane that owns it', () => {
    const core = jobRuns(workflow.jobs['test-core']);
    for (const command of [
      'test:ci:security',
      'test:ci:services',
      'test:ci:runtime-agent',
      'test:ci:runtime-sessions',
      'test:ci:runtime-other',
      'test:ci:channels',
      'test:ci:telegram',
      'test:ci:domain-services',
      'test:ci:memory',
      'test:ci:memory-bench',
    ]) {
      expect(core).toContain(command);
    }

    const surfaces = jobRuns(workflow.jobs['test-surfaces']);
    for (const command of [
      'test:ci:api',
      'test:ci:ai-gateway',
      'test:ci:domain-zavorthControl',
      'test:ci:domain-web',
      'test:ci:domain-shared',
    ]) {
      expect(surfaces).toContain(command);
    }

    const platform = jobRuns(workflow.jobs['test-platform']);
    expect(platform).toContain('test:ci:platform');
    expect(platform).toContain('test:ci:integration');

    expect(jobRuns(workflow.jobs['monorepo-suite'])).toContain('npm run test:ci');
  });

  it('installs Playwright where the suite boots a real browser', () => {
    for (const jobId of ['test-core', 'monorepo-suite']) {
      const installs = workflow.jobs[jobId].steps.some((step) =>
        step.run?.includes('npx playwright install --with-deps chromium'));
      expect(installs).toBe(true);
    }
  });

  it('checks out the repository and pins Node 24 in every job', () => {
    for (const job of Object.values(workflow.jobs)) {
      const checkout = job.steps.find((step) => step.uses === 'actions/checkout@v4');
      expect(checkout).toBeDefined();
      const node = job.steps.find((step) => step.uses === 'actions/setup-node@v4');
      expect(node?.with?.['node-version']).toBe(24);
    }
  });

  it('keeps every workflow step executable with exactly one uses or run entry', () => {
    for (const [jobId, job] of Object.entries(workflow.jobs)) {
      for (const step of job.steps) {
        expect({
          jobId,
          step: step.name,
          executable: Boolean(step.uses) !== Boolean(step.run),
        }).toEqual({
          jobId,
          step: step.name,
          executable: true,
        });
      }
    }
  });
});
