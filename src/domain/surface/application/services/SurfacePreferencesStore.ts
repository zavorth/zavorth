import fs from 'node:fs';
import path from 'node:path';
import { resolveZavorthLocalStateFile } from '../../../../shared/config/localStatePaths.js';
import { logger } from '../../../../logger.js';

export interface SurfacePreferencesState {
  readonly prismUiEnabled: boolean;
  readonly updatedAt: string;
}

const DEFAULT_SURFACE_PREFERENCES: SurfacePreferencesState = {
  prismUiEnabled: true,
  updatedAt: new Date(0).toISOString(),
};

let preferencesFileOverride: string | null = null;

/**
 * Overrides the persisted surface preferences file path (primarily for isolated tests).
 */
export function setSurfacePreferencesFileOverride(filePath: string | null): void {
  const trimmed = String(filePath ?? '').trim();
  preferencesFileOverride = trimmed.length > 0 ? trimmed : null;
}

function resolvePreferencesFilePath(): string {
  if (preferencesFileOverride) {
    return preferencesFileOverride;
  }
  return resolveZavorthLocalStateFile('surface-preferences.json');
}

function readPreferencesFromDisk(filePath: string): SurfacePreferencesState {
  try {
    if (!fs.existsSync(filePath)) {
      return DEFAULT_SURFACE_PREFERENCES;
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SurfacePreferencesState>;
    return {
      prismUiEnabled: typeof parsed.prismUiEnabled === 'boolean' ? parsed.prismUiEnabled : true,
      updatedAt:
        typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim().length > 0
          ? parsed.updatedAt
          : DEFAULT_SURFACE_PREFERENCES.updatedAt,
    };
  } catch (error: unknown) {
    logger.warn('[SurfacePreferencesStore] Failed to read preferences; using defaults.', {
      filePath,
      error: error instanceof Error ? error.message : String(error),
    });
    return DEFAULT_SURFACE_PREFERENCES;
  }
}

function writePreferencesToDisk(filePath: string, nextState: SurfacePreferencesState): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(nextState, null, 2)}\n`, 'utf8');
  fs.renameSync(tempPath, filePath);
}

export function getSurfacePreferences(): SurfacePreferencesState {
  return readPreferencesFromDisk(resolvePreferencesFilePath());
}

export function isPrismUiEnabled(): boolean {
  return getSurfacePreferences().prismUiEnabled;
}

export function setPrismUiEnabled(enabled: boolean): SurfacePreferencesState {
  const filePath = resolvePreferencesFilePath();
  const nextState: SurfacePreferencesState = {
    prismUiEnabled: Boolean(enabled),
    updatedAt: new Date().toISOString(),
  };
  writePreferencesToDisk(filePath, nextState);
  return nextState;
}
