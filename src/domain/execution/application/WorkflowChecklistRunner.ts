import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { logger } from '../../../logger.js';

export interface WorkflowChecklistDefinition {
  readonly id: string;
  readonly name: string;
  readonly steps: readonly string[];
  readonly filePath: string;
}

/**
 * Discovers reusable post-edit verification workflows (`/run-workflow` style)
 * from `.zavorth/workflows/*.yaml|yml|md`.
 */
export class WorkflowChecklistRegistry {
  private readonly workspaceRoot: string;

  constructor(workspaceRoot: string = process.cwd()) {
    this.workspaceRoot = path.resolve(workspaceRoot);
  }

  public listWorkflows(): WorkflowChecklistDefinition[] {
    const dir = path.join(this.workspaceRoot, '.zavorth', 'workflows');
    if (!fs.existsSync(dir)) return [];

    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml') || f.endsWith('.md'));

    const results: WorkflowChecklistDefinition[] = [];
    for (const file of files) {
      const filePath = path.join(dir, file);
      const id = file.replace(/\.(yaml|yml|md)$/i, '');
      const raw = fs.readFileSync(filePath, 'utf8');
      if (file.endsWith('.md')) {
        const steps = raw
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => /^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line))
          .map((line) => line.replace(/^([-*]|\d+\.)\s+/, '').trim());
        results.push({ id, name: id, steps, filePath });
      } else {
        try {
          const parsed = yaml.load(raw) as { name?: string; steps?: unknown[] } | null;
          const steps = Array.isArray(parsed?.steps) ? parsed.steps.map(String) : [];
          results.push({
            id,
            name: typeof parsed?.name === 'string' ? parsed.name : id,
            steps,
            filePath,
          });
        } catch (error) { logger.debug('Skip invalid YAML checklist', error); }
      }
    }
    return results;
  }
}
