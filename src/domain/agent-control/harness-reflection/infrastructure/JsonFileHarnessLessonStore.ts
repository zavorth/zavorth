import { promises as fs } from 'node:fs';
import path from 'node:path';

import type { IHarnessLessonStorePort } from '../HarnessReflectionPorts.js';
import type { HarnessLesson } from '../types.js';

/**
 * File-backed lesson store. Writes are atomic (temporary file + rename) so
 * a crash mid-write never truncates the canonical lesson journal.
 */
export class JsonFileHarnessLessonStore implements IHarnessLessonStorePort {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
  }

  public async listLessons(): Promise<readonly HarnessLesson[]> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf-8');
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        throw new Error(`Harness lesson journal is malformed: expected an array at ${this.filePath}`);
      }
      return parsed.filter(isHarnessLessonLike);
    } catch (error: unknown) {
      if (error instanceof SyntaxError) {
        throw new Error(`Harness lesson journal is corrupted JSON: ${this.filePath}`);
      }
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        throw error;
      }
      return [];
    }
  }

  public async appendLesson(lesson: HarnessLesson): Promise<void> {
    const lessons = [...(await this.listLessons()), lesson];
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const temporaryPath = `${this.filePath}.tmp-${Date.now()}`;
    await fs.writeFile(temporaryPath, JSON.stringify(lessons, null, 2), 'utf-8');
    await fs.rename(temporaryPath, this.filePath);
  }
}

function isHarnessLessonLike(value: unknown): value is HarnessLesson {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return typeof candidate.id === 'string'
    && typeof candidate.caseSummary === 'string'
    && (candidate.verdict === 'improved'
      || candidate.verdict === 'regressed'
      || candidate.verdict === 'unchanged'
      || candidate.verdict === 'inconclusive')
    && typeof candidate.proposalRationale === 'string'
    && typeof candidate.observedAt === 'string'
    && typeof candidate.component === 'object'
    && candidate.component !== null
    && typeof (candidate.component as Record<string, unknown>).kind === 'string'
    && typeof (candidate.component as Record<string, unknown>).id === 'string';
}
