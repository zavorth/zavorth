import fs from 'node:fs';
import path from 'node:path';
import { findProjectRoot } from './configHelpers.js';
import { loadZavorthYaml } from './zavorthYaml.js';
import { logger } from '../../logger.js';

export const RECALL_SCORING_ENV_VAR = 'ZAVORTH_MEMORY_RECALL_SCORER_ENABLED';

export type RecallScoringMode = 'live' | 'flag' | 'off';

export type RecallScoringSource =
  | 'yaml'
  | 'env-deprecated'
  | 'fresh-default'
  | 'existing-default'
  | 'runtime-override';

export interface RecallScoringResolution {
  readonly mode: RecallScoringMode;
  readonly source: RecallScoringSource;
}

export interface RecallScoringInputs {
  readonly yamlValue?: RecallScoringMode | null;
  readonly envValue?: string | null;
  readonly isFreshInstall?: boolean | null;
}

const VALID_MODES: ReadonlySet<string> = new Set(['live', 'flag', 'off']);

function normalizeYamlValue(value: RecallScoringInputs['yamlValue']): RecallScoringMode | null {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  return VALID_MODES.has(normalized) ? (normalized as RecallScoringMode) : null;
}

function normalizeEnvValue(value: RecallScoringInputs['envValue']): RecallScoringMode | null {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === '1' || normalized === 'true' || normalized === 'live') {
    return 'live';
  }
  if (normalized === '0' || normalized === 'false' || normalized === 'off') {
    return 'off';
  }
  if (normalized === 'flag') {
    return 'flag';
  }
  return null;
}

/**
 * Resolves the effective recall-scoring mode.
 *
 * Precedence (highest first):
 * 1. Explicit `memory.recallScoring` in zavorth.yml (source: yaml).
 * 2. Deprecated `ZAVORTH_MEMORY_RECALL_SCORER_ENABLED` env var (source: env-deprecated).
 * 3. Fresh installs default to live scoring; existing installs keep the
 *    legacy deterministic behavior until they opt in (sources: fresh-default,
 *    existing-default). This is the migration guard: nobody wakes up with
 *    changed behavior.
 */
export function resolveRecallScoringMode(inputs: RecallScoringInputs = {}): RecallScoringResolution {
  const yamlMode = normalizeYamlValue(inputs.yamlValue ?? null);
  if (yamlMode) {
    return { mode: yamlMode, source: 'yaml' };
  }

  const envMode = normalizeEnvValue(inputs.envValue ?? null);
  if (envMode) {
    return { mode: envMode, source: 'env-deprecated' };
  }

  if (inputs.isFreshInstall === false) {
    return { mode: 'flag', source: 'existing-default' };
  }
  return { mode: 'live', source: 'fresh-default' };
}

export interface FreshInstallProbe {
  readonly yamlExists: boolean;
  readonly dataDirExists: boolean;
}

/**
 * A home is "fresh" when it has neither a zavorth.yml nor a data directory:
 * nothing was ever configured or produced here, so new defaults apply.
 * Anything else counts as an existing install guarded by the old behavior.
 */
export function detectMemoryScoringFreshInstall(probe: FreshInstallProbe): boolean {
  return probe.yamlExists === false && probe.dataDirExists === false;
}

export interface MemoryScoringRuntimeProbe {
  readonly projectRoot?: string | null;
  readonly dataDir?: string | null;
}

export function probeMemoryScoringFreshness(probe: MemoryScoringRuntimeProbe = {}): boolean {
  const root = probe.projectRoot || findProjectRoot();
  const yamlExists =
    fs.existsSync(path.join(root, 'zavorth.yml')) || fs.existsSync(path.join(root, 'zavorth.yaml'));
  const dataDir = probe.dataDir || path.join(process.cwd(), 'data');
  let dataDirExists = false;
  try {
    dataDirExists = fs.existsSync(dataDir);
  } catch (error: unknown) {
    logger.warn('[MemoryScoring] Failed to probe data directory, assuming fresh install:', error);
    dataDirExists = false;
  }
  return detectMemoryScoringFreshInstall({ yamlExists, dataDirExists });
}

export interface MemoryScoringRuntimeResolution extends RecallScoringResolution {
  readonly yamlValue: RecallScoringMode | null;
}

/**
 * Full resolution for service constructors: reads zavorth.yml, honors the
 * deprecated env var with a one-time warning, and applies the migration guard.
 */
export function resolveMemoryScoringRuntime(
  options: {
    readonly yamlValue?: RecallScoringMode | null;
    readonly env?: NodeJS.ProcessEnv;
    readonly isFreshInstall?: boolean | null;
    readonly projectRoot?: string | null;
    readonly dataDir?: string | null;
  } = {},
): MemoryScoringRuntimeResolution {
  const env = options.env || process.env;
  let yamlValue = options.yamlValue ?? null;
  if (yamlValue === null || yamlValue === undefined) {
    try {
      const yamlConfig = loadZavorthYaml(options.projectRoot || undefined);
      yamlValue = normalizeYamlValue(yamlConfig.memory?.recallScoring ?? null);
    } catch (error: unknown) {
      logger.warn('[MemoryScoring] Failed to read memory.recallScoring from zavorth.yml:', error);
      yamlValue = null;
    }
  }

  const rawEnv = env[RECALL_SCORING_ENV_VAR];
  if (typeof rawEnv === 'string' && rawEnv.trim() !== '') {
    logDeprecatedEnvWarningOnce();
  }

  const isFreshInstall =
    typeof options.isFreshInstall === 'boolean'
      ? options.isFreshInstall
      : probeMemoryScoringFreshness({ projectRoot: options.projectRoot, dataDir: options.dataDir });

  const resolved = resolveRecallScoringMode({ yamlValue, envValue: rawEnv, isFreshInstall });
  return { ...resolved, yamlValue };
}

let deprecatedEnvWarned = false;

function logDeprecatedEnvWarningOnce(): void {
  if (deprecatedEnvWarned) {
    return;
  }
  deprecatedEnvWarned = true;
  logger.warn(
    `[MemoryScoring] ${RECALL_SCORING_ENV_VAR} is deprecated and will be removed; ` +
      'set memory.recallScoring (live|flag|off) in zavorth.yml instead.',
  );
}
