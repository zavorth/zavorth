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
  needs?: string[];
  steps: Step[];
}

interface Workflow {
  permissions?: Record<string, string>;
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

describe('test governance workflow contracts', () => {
  it('waits for the monorepo suite before aggregating its artifact', () => {
    expect(workflow('ci.yml').jobs['test-metrics'].needs).toContain('monorepo-suite');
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
