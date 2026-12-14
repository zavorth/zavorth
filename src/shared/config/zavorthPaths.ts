import path from 'node:path';
import { envString } from './runtimeEnv.js';
import { homeDirectory } from './processEnvironment.js';

/**
 * Resolves the canonical Zavorth home directory (`ZAVORTH_HOME` when set,
 * otherwise `<homedir>/.zavorth`). All runtime state stores must derive their
 * default paths from here rather than `process.cwd()` or `os.homedir()`.
 */
export function resolveZavorthHomeDir(): string {
  const configured = envString('ZAVORTH_HOME');
  if (configured && configured.trim().length > 0) {
    return path.resolve(configured.trim());
  }
  const home = homeDirectory() ?? process.cwd();
  return path.join(home, '.zavorth');
}

/**
 * Resolves a subdirectory or file path under the canonical Zavorth runtime
 * state root (`<ZAVORTH_HOME>/data/...` when `ZAVORTH_HOME` is explicitly set,
 * otherwise `<fallbackBase>/data/...`).
 */
export function resolveZavorthDataDir(fallbackBase: string, ...segments: string[]): string {
  const configured = envString('ZAVORTH_HOME');
  const baseRoot = configured && configured.trim().length > 0
    ? path.resolve(configured.trim())
    : fallbackBase;
  return path.join(baseRoot, 'data', ...segments);
}

export type ExecutionPipelineMode = 'unified' | 'legacy';

/**
 * Resolves the turn execution pipeline feature flag (`ZAVORTH_EXECUTION_PIPELINE`).
 * Defaults to `'unified'`; `'legacy'` acts strictly on turn dispatch seams.
 */
export function resolveExecutionPipelineMode(): ExecutionPipelineMode {
  const raw = envString('ZAVORTH_EXECUTION_PIPELINE')?.trim().toLowerCase();
  return raw === 'legacy' ? 'legacy' : 'unified';
}
