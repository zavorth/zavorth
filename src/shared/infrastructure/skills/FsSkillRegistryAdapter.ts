import * as fs from 'node:fs';
import * as path from 'node:path';
import type { SkillRegistryPort } from '../../../domain/ecosystem/skills/domain/SkillAuditPorts.js';
import { logger } from '../../../logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';

/**
 * Filesystem-backed skill registry: writes the promoted skill's files under
 * `${projectRoot}/skills/${skillId}/`. Errors are surfaced, never swallowed.
 */
export class FsSkillRegistryAdapter implements SkillRegistryPort {
  private readonly projectRoot: string;

  constructor(projectRoot: string) {
    this.projectRoot = path.resolve(projectRoot);
  }

  public persist(skillId: string, files: Readonly<Record<string, string>>): void {
    const skillDir = path.join(this.projectRoot, 'skills', skillId);
    fs.mkdirSync(skillDir, { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      const target = path.join(skillDir, name);
      try {
        fs.writeFileSync(target, content, 'utf8');
      } catch (err: unknown) {
        logger.warn(`[FsSkillRegistryAdapter] Failed to write skill file ${target}`, {
          error: asErrorLike(err).message,
        });
        throw err;
      }
    }
  }
}
