import { loadZavorthYaml } from './zavorthYaml.js';
import { logger } from '../../logger.js';

export type ObservabilitySource = 'argv' | 'yaml' | 'env-deprecated' | 'default';

export interface ObservabilityYaml {
  readonly debug?: boolean;
  readonly debugBoot?: boolean;
  readonly debugFailures?: boolean;
  readonly inkDebug?: boolean;
  readonly logLevel?: string;
  readonly logFormat?: string;
  readonly logMaxFileSize?: string;
  readonly logRetentionDays?: number;
  readonly logMaxFiles?: number;
  readonly callLogRetentionDays?: number;
  readonly callLogMaxEntries?: number;
  readonly runtimeLogRotationMaxBytes?: number;
  readonly runtimeLogRotationMaxFiles?: number;
}

export function loadObservabilityYaml(projectRoot?: string): ObservabilityYaml {
  const section = loadZavorthYaml(projectRoot).observability;
  if (!section || typeof section !== 'object') {
    return {};
  }
  const pickString = (value: unknown): string | undefined =>
    typeof value === 'string' ? value : undefined;
  const pickNumber = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  return {
    ...(typeof section.debug === 'boolean' ? { debug: section.debug } : {}),
    ...(typeof section.debugBoot === 'boolean' ? { debugBoot: section.debugBoot } : {}),
    ...(typeof section.debugFailures === 'boolean' ? { debugFailures: section.debugFailures } : {}),
    ...(typeof section.inkDebug === 'boolean' ? { inkDebug: section.inkDebug } : {}),
    ...(pickString(section.logLevel) !== undefined ? { logLevel: pickString(section.logLevel) } : {}),
    ...(pickString(section.logFormat) !== undefined ? { logFormat: pickString(section.logFormat) } : {}),
    ...(pickString(section.logMaxFileSize) !== undefined
      ? { logMaxFileSize: pickString(section.logMaxFileSize) }
      : {}),
    ...(pickNumber(section.logRetentionDays) !== undefined
      ? { logRetentionDays: pickNumber(section.logRetentionDays) }
      : {}),
    ...(pickNumber(section.logMaxFiles) !== undefined ? { logMaxFiles: pickNumber(section.logMaxFiles) } : {}),
    ...(pickNumber(section.callLogRetentionDays) !== undefined
      ? { callLogRetentionDays: pickNumber(section.callLogRetentionDays) }
      : {}),
    ...(pickNumber(section.callLogMaxEntries) !== undefined
      ? { callLogMaxEntries: pickNumber(section.callLogMaxEntries) }
      : {}),
    ...(pickNumber(section.runtimeLogRotationMaxBytes) !== undefined
      ? { runtimeLogRotationMaxBytes: pickNumber(section.runtimeLogRotationMaxBytes) }
      : {}),
    ...(pickNumber(section.runtimeLogRotationMaxFiles) !== undefined
      ? { runtimeLogRotationMaxFiles: pickNumber(section.runtimeLogRotationMaxFiles) }
      : {}),
  };
}

const warnedVars = new Set<string>();

function warnDeprecatedEnv(envVar: string, yamlKey: string): void {
  if (warnedVars.has(envVar)) {
    return;
  }
  warnedVars.add(envVar);
  logger.warn(`[observability] Deprecated env var: ${envVar}; set observability.${yamlKey} in zavorth.yml instead.`);
}

function readEnvTrimmed(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key];
  return typeof value === 'string' ? value.trim() : '';
}

function isStrictOneFlag(raw: string): boolean {
  return raw.trim() === '1';
}

export function resolveDebugEnabled(input: {
  readonly yamlDebug?: boolean | null;
  readonly env?: NodeJS.ProcessEnv;
  readonly argvDebug?: boolean;
}): { enabled: boolean; source: ObservabilitySource } {
  if (input.argvDebug) {
    return { enabled: true, source: 'argv' };
  }
  if (typeof input.yamlDebug === 'boolean') {
    return { enabled: input.yamlDebug, source: 'yaml' };
  }
  const env = input.env || process.env;
  if (isStrictOneFlag(readEnvTrimmed(env, 'ZAVORTH_DEBUG'))) {
    warnDeprecatedEnv('ZAVORTH_DEBUG', 'debug');
    return { enabled: true, source: 'env-deprecated' };
  }
  return { enabled: false, source: 'default' };
}

export function resolveDebugFlag(input: {
  readonly yamlValue?: boolean | null;
  readonly envValue?: string | null;
  readonly envVar: string;
  readonly yamlKey: string;
}): { enabled: boolean; source: ObservabilitySource } {
  if (typeof input.yamlValue === 'boolean') {
    return { enabled: input.yamlValue, source: 'yaml' };
  }
  if (typeof input.envValue === 'string' && isStrictOneFlag(input.envValue)) {
    warnDeprecatedEnv(input.envVar, input.yamlKey);
    return { enabled: true, source: 'env-deprecated' };
  }
  return { enabled: false, source: 'default' };
}

export function selectRawString(input: {
  readonly yamlValue?: string | null;
  readonly envValue?: string | null;
  readonly envVar: string;
  readonly yamlKey: string;
}): { value: string | null; source: ObservabilitySource } {
  const yaml = typeof input.yamlValue === 'string' ? input.yamlValue.trim() : '';
  if (yaml) {
    return { value: yaml, source: 'yaml' };
  }
  const env = typeof input.envValue === 'string' ? input.envValue.trim() : '';
  if (env) {
    warnDeprecatedEnv(input.envVar, input.yamlKey);
    return { value: env, source: 'env-deprecated' };
  }
  return { value: null, source: 'default' };
}

export function selectRawNumber(input: {
  readonly yamlValue?: number | null;
  readonly envValue?: string | null;
  readonly envVar: string;
  readonly yamlKey: string;
}): { value: number | null; source: ObservabilitySource } {
  if (typeof input.yamlValue === 'number' && Number.isFinite(input.yamlValue) && input.yamlValue > 0) {
    return { value: Math.floor(input.yamlValue), source: 'yaml' };
  }
  const selected = selectRawString({ ...input, yamlValue: null });
  if (selected.value === null) {
    return { value: null, source: 'default' };
  }
  const parsed = Number.parseInt(selected.value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return { value: null, source: 'default' };
  }
  return { value: parsed, source: selected.source };
}
