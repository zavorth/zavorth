/**
 * Minimal stub for Zavorth YAML config — development only.
 * The real implementation lives in src/shared/config/zavorthYaml.ts
 */

export interface ZavorthYamlConfig {
  version?: number;
  observability?: {
    logMaxFileSize?: string;
    logRetentionDays?: number;
    callLogRetentionDays?: number;
    logMaxFiles?: number;
    callLogMaxEntries?: number;
  };
}

let cachedConfig: ZavorthYamlConfig | null = null;

export function loadZavorthYaml(): ZavorthYamlConfig {
  if (cachedConfig) return cachedConfig;
  cachedConfig = {
    observability: {},
  };
  return cachedConfig;
}

export const ProviderSettingsSchema = {
  parse: (data: unknown) => data,
};

export type ProviderSettings = Record<string, unknown>;

export const ZavorthYamlSchema = {
  parse: (data: unknown) => data,
};

export function updateProviderInZavorthYaml(): void {
  // noop
}

export function getDefaultChannelTarget(): string {
  return 'web';
}