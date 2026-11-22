import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

interface Step {
  name?: string;
  uses?: string;
  run?: string;
}

interface Workflow {
  jobs: Record<string, { steps: Step[] }>;
}

const workflowNames = ['ci.yml', 'lint.yml', 'test-governance.yml'];

function readWorkflow(name: string): Workflow {
  const root = path.resolve(__dirname, '..', '..');
  return yaml.load(
    fs.readFileSync(path.join(root, '.github', 'workflows', name), 'utf8'),
  ) as Workflow;
}

describe('workflow step integrity', () => {
  it.each(workflowNames)('keeps action and command steps executable in %s', (name) => {
    const workflow = readWorkflow(name);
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

  it('keeps Bun setup separate from dependency installation in the lint workflow', () => {
    const workflow = readWorkflow('lint.yml');
    for (const job of Object.values(workflow.jobs)) {
      const setupIndexes = job.steps
        .map((step, index) => step.uses === 'oven-sh/setup-bun@v2' ? index : -1)
        .filter((index) => index >= 0);
      for (const index of setupIndexes) {
        expect(job.steps[index].run).toBeUndefined();
        expect(job.steps[index + 1]).toMatchObject({
          name: 'Install dependencies',
          run: 'bun install --frozen-lockfile --ignore-scripts',
        });
      }
    }
  });
});
