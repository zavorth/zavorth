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
  steps: WorkflowStep[];
  needs?: string[];
  strategy?: {
    'fail-fast': boolean;
    matrix: {
      group: string[];
      shard: number[];
    };
  };
}

interface CiWorkflow {
  env: Record<string, string>;
  jobs: Record<string, WorkflowJob>;
}

const root = path.resolve(__dirname, '..', '..');
const workflow = yaml.load(
  fs.readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8'),
) as CiWorkflow;

function cacheSteps(job: WorkflowJob) {
  return job.steps.filter((step) => step.uses === 'actions/cache@v6');
}

describe('intelligent Jest CI workflow', () => {
  it('uses the pull-request base with full Git history for affected selection', () => {
    expect(workflow.env.ZAVORTH_JEST_CHANGED_SINCE).toContain('pull_request');
    expect(workflow.env.ZAVORTH_JEST_CHANGED_SINCE).toContain('pull_request.base.sha');

    for (const job of Object.values(workflow.jobs)) {
      const checkout = job.steps.find((step) => step.uses === 'actions/checkout@v4');
      expect(checkout?.with?.['fetch-depth']).toBe(0);
    }
  });

  it('shards every heavy group twice and makes the release gate depend on all shards', () => {
    const job = workflow.jobs['test-sharded'];
    expect(job.strategy?.matrix.group).toEqual([
      'runtime-agent',
      'domain-services',
      'zavorth-control',
      'platform',
    ]);
    expect(job.strategy?.matrix.shard).toEqual([1, 2]);
    expect(job.strategy?.['fail-fast']).toBe(false);
    expect(job.steps.some((step) => (
      step.run?.includes('--group=${{ matrix.group }}')
      && step.run.includes('--shard=${{ matrix.shard }}/2')
    ))).toBe(true);
    expect(workflow.jobs['release-check'].needs).toContain('test-sharded');
  });

  it('does not run the sharded groups again in their former jobs', () => {
    const formerCommands = new Map([
      ['test-core', ['test:ci:runtime-agent', 'test:ci:domain-services']],
      ['test-surfaces', ['test:ci:ai-gateway']],
      ['test-platform', ['test:ci:platform']],
    ]);

    for (const [jobId, commands] of formerCommands) {
      const runs = workflow.jobs[jobId].steps.map((step) => step.run || '').join('\n');
      for (const command of commands) {
        expect(runs).not.toContain(command);
      }
    }
  });

  it('caches Bun downloads in every job without caching node_modules', () => {
    for (const job of Object.values(workflow.jobs)) {
      const caches = cacheSteps(job);
      const installsBunDependencies = job.steps.some((step) => step.run?.includes('bun install'));
      if (installsBunDependencies) {
        expect(caches.some((step) => step.with?.path === '~/.bun/install/cache')).toBe(true);
      }
      expect(caches.every((step) => !String(step.with?.path).includes('node_modules'))).toBe(true);
    }
  });

  it('restores a commit-versioned Jest cache in every Jest job', () => {
    const jestJobIds = [
      'test-core',
      'test-sharded',
      'monorepo-suite',
      'test-surfaces',
      'test-platform',
    ];

    for (const jobId of jestJobIds) {
      const jestCache = cacheSteps(workflow.jobs[jobId])
        .find((step) => step.with?.path === '.cache/jest');
      expect(jestCache).toBeDefined();
      expect(String(jestCache?.with?.key)).toContain('github.sha');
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
