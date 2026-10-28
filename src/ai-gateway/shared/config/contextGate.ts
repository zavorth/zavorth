/**
 * Context Gate stub — development only.
 * The real implementation lives in src/shared/config/contextGate.ts
 */

export interface ContextYaml {
  maxBodySizeBytes?: number;
}

let cachedConfig: ContextYaml | null = null;

export function loadContextYaml(): ContextYaml {
  if (cachedConfig) return cachedConfig;
  cachedConfig = {
    maxBodySizeBytes: 10 * 1024 * 1024, // 10 MB default
  };
  return cachedConfig;
}