import * as fs from 'node:fs';
import * as path from 'node:path';

import { logger } from '../../../../../ai-gateway/shared/utils/logger.js';
import { readProviderRuntimeConfig } from '../../../../providers/domain/ports/ProviderRuntimeConfigPort.js';
import {
  COMPANION_PROFILE_SCHEMA,
  CompanionProfileValidationError,
  type CompanionProfile,
} from '../../contracts/CompanionProfileContracts.js';

export interface CompanionProfileServiceOptions {
  readonly storageRoot?: string;
}

const PROFILE_FILE_NAME = 'profile.json';

/**
 * Durable Thea profile (U0.5). Same persistence discipline as the companion
 * mode state: atomic tmp+rename writes, schema validation at both edges, and
 * a corrupt file is treated as absent - one loud error, never a silent
 * rewrite.
 */
export class CompanionProfileService {
  private readonly profileFilePath: string;

  public constructor(options: CompanionProfileServiceOptions = {}) {
    const storageRoot = options.storageRoot ?? path.join(
      path.resolve(readProviderRuntimeConfig().projectRoot),
      'data',
      'runtime',
      'companion',
    );
    this.profileFilePath = path.join(storageRoot, PROFILE_FILE_NAME);
  }

  public getProfile(): CompanionProfile | null {
    let raw: string;
    try {
      raw = fs.readFileSync(this.profileFilePath, 'utf8');
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      return this.treatAsAbsent('Failed to read the companion profile file', error);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error: unknown) {
      return this.treatAsAbsent('The companion profile file is not parsable JSON', error);
    }
    const validated = COMPANION_PROFILE_SCHEMA.safeParse(parsed);
    if (!validated.success) {
      return this.treatAsAbsent('The companion profile file is invalid', validated.error);
    }
    return validated.data;
  }

  public saveProfile(profile: CompanionProfile): CompanionProfile {
    const validated = COMPANION_PROFILE_SCHEMA.safeParse(profile);
    if (!validated.success) {
      throw new CompanionProfileValidationError(
        validated.error.issues.map((issue) => `${issue.path.length > 0 ? issue.path.join('.') : '(root)'}: ${issue.message}`),
      );
    }
    this.persist(validated.data);
    return validated.data;
  }

  private treatAsAbsent(reason: string, error: unknown): null {
    logger.error(
      `[CompanionProfile] ${reason}; the profile is treated as absent and the file was not rewritten: ${this.profileFilePath}`,
      { error: error instanceof Error ? error.message : String(error) },
    );
    return null;
  }

  private persist(profile: CompanionProfile): void {
    fs.mkdirSync(path.dirname(this.profileFilePath), { recursive: true });
    const tmpPath = `${this.profileFilePath}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(profile, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, this.profileFilePath);
  }
}
