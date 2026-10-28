/**
 * Observability Gate — minimal stub for development.
 * The real implementation is being developed in a parallel lane.
 */

export interface ObservabilityConfig {
  logMaxFileSize?: string;
  logRetentionDays?: number;
  callLogRetentionDays?: number;
  logMaxFiles?: number;
  callLogMaxEntries?: number;
  logLevel?: string;
  logFormat?: string;
}

let cachedConfig: ObservabilityConfig | null = null;

export function loadObservabilityYaml(): ObservabilityConfig {
  if (cachedConfig) return cachedConfig;
  cachedConfig = {};
  return cachedConfig;
}

export function selectRawString(options: {
  yamlValue: string | null;
  envValue: string | null;
  envVar: string;
  yamlKey: string;
}): { value: string | null; source: 'yaml' | 'env' | 'default' } {
  if (options.envValue !== null) return { value: options.envValue, source: 'env' };
  if (options.yamlValue !== null) return { value: options.yamlValue, source: 'yaml' };
  return { value: null, source: 'default' };
}

export function selectRawNumber(options: {
  yamlValue: number | null;
  envValue: string | null;
  envVar: string;
  yamlKey: string;
}): { value: number | null; source: 'yaml' | 'env' | 'default' } {
  if (options.envValue !== null) {
    const parsed = Number.parseInt(options.envValue, 10);
    if (!Number.isNaN(parsed)) return { value: parsed, source: 'env' };
  }
  if (options.yamlValue !== null) return { value: options.yamlValue, source: 'yaml' };
  return { value: null, source: 'default' };
}