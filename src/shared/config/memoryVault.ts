/**
 * The memory vault — where the indexed knowledge of a project lives.
 *
 * The vault belongs to Zavorth, not to the engine that indexes it: the name
 * says what it is, so the engine behind it can be replaced without the
 * operator renaming anything.
 *
 * There is one decision with one owner: `zavorth.yml` names the vault, the
 * env var carries that answer across a process boundary (the launcher of the
 * indexing engine), and the default is the folder the project owns. There is
 * no third name and no deprecated fallback.
 */

import path from 'node:path';

/** The vault folder of a project, relative to its root, when nothing says otherwise. */
export const DEFAULT_MEMORY_VAULT_RELATIVE_PATH = 'data/memory_vault';

/** The env var that carries the vault path across a process boundary. */
export const MEMORY_VAULT_ENV_KEY = 'ZAVORTH_MEMORY_VAULT_DIR';

/** Where the chosen path came from. */
export type MemoryVaultDirSource = 'yaml' | 'env' | 'default';

export type MemoryVaultDirSelection = {
  /** The absolute path of the vault. */
  readonly dir: string;
  /** Which answer won. */
  readonly source: MemoryVaultDirSource;
};

/**
 * Chooses where the vault lives.
 *
 * The order is the order of authority: the configuration of the project wins,
 * the process boundary wins over the default, and the default is the folder
 * the project owns. A relative path is resolved against the project root, so
 * the answer never depends on the current working directory.
 */
export function selectMemoryVaultDir(input: {
  /** The `memory.vaultDir` of `zavorth.yml`, when it names one. */
  readonly yamlDir?: string | null;
  /** The environment of the process. */
  readonly env?: NodeJS.ProcessEnv;
  /** The root of the project the vault belongs to. */
  readonly projectRoot: string;
}): MemoryVaultDirSelection {
  const projectRoot = path.resolve(input.projectRoot);
  const yamlDir = typeof input.yamlDir === 'string' ? input.yamlDir.trim() : '';
  if (yamlDir) {
    return { dir: path.resolve(projectRoot, yamlDir), source: 'yaml' };
  }

  const env = input.env ?? process.env;
  const envValue = typeof env[MEMORY_VAULT_ENV_KEY] === 'string'
    ? (env[MEMORY_VAULT_ENV_KEY] as string).trim()
    : '';
  if (envValue) {
    return { dir: path.resolve(projectRoot, envValue), source: 'env' };
  }

  return {
    dir: path.resolve(projectRoot, DEFAULT_MEMORY_VAULT_RELATIVE_PATH),
    source: 'default',
  };
}
