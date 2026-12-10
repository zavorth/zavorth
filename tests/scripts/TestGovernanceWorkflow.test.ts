import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

interface Step {
  name?: string;
  id?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, unknown>;
  'continue-on-error'?: boolean;
}

interface Job {
  'timeout-minutes'?: number;
  if?: string;
  needs?: string | string[];
  steps: Step[];
}

interface Workflow {
  permissions?: Record<string, string>;
  on?: {
    schedule?: Array<Record<string, unknown>>;
    workflow_dispatch?: unknown;
    [key: string]: unknown;
  };
  concurrency?: Record<string, unknown>;
  env?: Record<string, unknown>;
  jobs: Record<string, Job>;
}

function workflow(name: string): Workflow {
  return yaml.load(fs.readFileSync(
    path.resolve(__dirname, '../../.github/workflows', name),
    'utf8',
  )) as Workflow;
}

function step(job: Job, name: string): Step {
  const found = job.steps.find((entry) => entry.name === name);
  if (!found) {
    throw new Error(`Missing workflow step: ${name}.`);
  }
  return found;
}

function needsOf(job: Job): string[] {
  if (Array.isArray(job.needs)) return job.needs;
  return job.needs ? [job.needs] : [];
}

describe('test governance workflow contracts', () => {
  it('waits for the monorepo suite before aggregating its artifact', () => {
    expect(needsOf(workflow('ci.yml').jobs['test-metrics'])).toContain('monorepo-suite');
  });

  it('keeps desktop installation failures and advisory canary outcomes visible', () => {
    for (const name of ['ci.yml', 'test-governance.yml']) {
      const current = workflow(name);
      const job = name === 'ci.yml' ? current.jobs['test-surfaces'] : current.jobs['nightly-suite'];
      expect(step(job, 'Install desktop test dependencies').run).not.toContain('|| true');
      expect(step(job, 'Desktop Jest canary (advisory)')['continue-on-error']).toBe(true);
      expect(step(job, 'Surface desktop canary outcome').run).toContain('::warning::');
      expect(step(job, 'Upload desktop test inventory').with?.name).toBe('desktop-test-inventory');
    }
  });

  it('does not persist checkout credentials in governance-producing workflows', () => {
    for (const name of ['ci.yml', 'test-governance.yml']) {
      for (const job of Object.values(workflow(name).jobs)) {
        for (const checkout of job.steps.filter((entry) => entry.uses === 'actions/checkout@v4')) {
          expect(checkout.with?.['persist-credentials']).toBe(false);
        }
      }
    }
  });

  it('keeps the pull-request CI focused on the build and test lanes', () => {
    const ci = workflow('ci.yml');
    expect(Object.keys(ci.jobs)).toEqual(expect.arrayContaining([
      'build',
      'test-core',
      'monorepo-suite',
      'test-surfaces',
      'test-platform',
      'release-check',
    ]));
    expect(needsOf(ci.jobs['release-check'])).toEqual(
      expect.arrayContaining(['test-core', 'test-surfaces', 'test-platform']),
    );
  });

  it('schedules a full nightly run with budgets and retained evidence', () => {
    const nightly = workflow('test-governance.yml');
    expect(nightly.on?.schedule).toHaveLength(1);
    expect(nightly.on?.workflow_dispatch).toBeDefined();
    expect(nightly.concurrency?.['cancel-in-progress']).toBe(false);
    expect(nightly.env?.ZAVORTH_JEST_REPORT_DIR).toBe('coverage/test-time');
    expect(nightly.jobs['nightly-suite']['timeout-minutes']).toBe(240);

    const steps = nightly.jobs['nightly-suite'].steps;
    expect(steps.some((entry) => entry.run === 'node scripts/check-flaky-test-registry.mjs')).toBe(true);
    expect(steps.some((entry) => entry.run === 'node scripts/audit-jest-group-coverage.mjs')).toBe(true);
    expect(steps.some((entry) => entry.run === 'npm run test:ci --silent -- --timeout-ms=600000')).toBe(true);
    expect(steps.some((entry) => (
      entry.run === 'node scripts/test-time-ratchet.mjs --report=coverage/test-time/jest-groups.json'
    ))).toBe(true);
    expect(steps.some((entry) => entry.run?.includes('scripts/test-metrics.mjs'))).toBe(true);
    expect(steps.some((entry) => entry.with?.['retention-days'] === 90)).toBe(true);
  });

  it('keeps the nightly governance additive instead of replacing the release gate', () => {
    const releaseRuns = workflow('ci.yml').jobs['release-check'].steps.map((entry) => entry.run || '').join('\n');
    expect(releaseRuns).not.toContain('test-metrics');
    expect(releaseRuns).not.toContain('test-time-ratchet');
  });

  it('keeps every new workflow step executable', () => {
    for (const current of [workflow('ci.yml'), workflow('test-governance.yml')]) {
      for (const job of Object.values(current.jobs)) {
        for (const entry of job.steps) {
          expect(Boolean(entry.uses) !== Boolean(entry.run)).toBe(true);
        }
      }
    }
  });

  it('grants nightly history read-only permissions and uploads only curated outputs', () => {
    const current = workflow('test-governance.yml');
    expect(current.permissions).toMatchObject({ contents: 'read', actions: 'read' });
    expect(current.permissions).not.toHaveProperty('actions', 'write');
    expect(current.permissions).not.toHaveProperty('contents', 'write');
    const job = current.jobs['nightly-suite'];
    const analysis = step(job, 'Analyze cross-run test governance');
    expect(analysis.run).toContain('--provider=github');
    expect(analysis.env?.GH_TOKEN).toBe('${{ github.token }}');
    expect(analysis.env?.ZAVORTH_GOVERNANCE_CURRENT_ELIGIBLE).toBe(
      "${{ steps.full_suite.outcome == 'success' && steps.time_ratchet.outcome == 'success' }}",
    );
    expect(step(job, 'Full grouped suite').id).toBe('full_suite');
    expect(step(job, 'Check declared time budgets').id).toBe('time_ratchet');
    const upload = step(job, 'Upload nightly governance history and analysis');
    expect(upload.with?.name).toBe('nightly-test-history');
    expect(upload.with?.path).toContain('history.json');
    expect(upload.with?.path).toContain('analysis.json');
    expect(upload.with?.path).toContain('brief.md');
    expect(upload.with?.path).not.toContain('downloads');
  });
});
