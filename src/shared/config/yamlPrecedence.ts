import { logger } from '../../logger.js';

const warnedVars = new Set<string>();

export function warnDeprecatedEnvVar(envVar: string, yamlPath: string): void {
  if (warnedVars.has(envVar)) {
    return;
  }
  warnedVars.add(envVar);
  logger.warn(`[config] Deprecated env var: ${envVar}; set ${yamlPath} in zavorth.yml instead.`);
}

/**
 * Single precedence rule for every behavior migration (the migration machine):
 * explicit YAML wins; otherwise a set (non-empty) env var wins with a one-time
 * deprecation warning; otherwise the fallback. Empty string counts as unset,
 * matching the codebase-wide `process.env.X || default` convention.
 */
export function yamlFirst<T>(
  yamlValue: T | null | undefined,
  envRaw: string | undefined,
  envVar: string,
  yamlPath: string,
  parseEnv: (raw: string) => T,
  fallback: T,
): T {
  if (yamlValue !== null && yamlValue !== undefined) {
    return yamlValue;
  }
  if (envRaw !== undefined && envRaw !== '') {
    warnDeprecatedEnvVar(envVar, yamlPath);
    return parseEnv(envRaw);
  }
  return fallback;
}
