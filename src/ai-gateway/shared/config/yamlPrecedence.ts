/**
 * YAML Precedence stub — development only.
 * The real implementation lives in src/shared/config/yamlPrecedence.ts
 */

export function yamlFirst<T>(yamlValue: T | null | undefined, envValue: T | null | undefined): T | null | undefined {
  if (yamlValue !== null && yamlValue !== undefined) return yamlValue;
  return envValue ?? null;
}