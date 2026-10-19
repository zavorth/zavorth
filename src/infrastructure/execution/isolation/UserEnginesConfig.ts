import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import type { DeclarativeEngineDefinition } from './DeclarativeCliIsolationRuntimeAdapter.js';
import { declarativeEngineDefinitionSchema } from './DeclarativeCliIsolationRuntimeAdapter.js';

/** The default one-shot sandbox image for the built-in Docker engine (P7.c/P7.d). */
export const DEFAULT_SANDBOX_IMAGE = 'zavorth-sandbox:latest';

export const userEnginesFileSchema = z
  .object({
    engines: z.array(declarativeEngineDefinitionSchema),
    /** The sandbox image for the built-in Docker engine (P7.d): absent -> DEFAULT_SANDBOX_IMAGE. */
    dockerImage: z.string().min(1).optional(),
  })
  .strict();

export interface UserEnginesFile {
  readonly engines: readonly DeclarativeEngineDefinition[];
  readonly dockerImage: string | null;
}

export interface UserEnginesIo {
  readonly exists: (path: string) => boolean;
  readonly read: (path: string) => string;
}

const defaultIo: UserEnginesIo = {
  exists: (path) => existsSync(path),
  read: (path) => readFileSync(path, 'utf8'),
};

function assertNoForbiddenKeys(raw: unknown): void {
  if (raw && typeof raw === 'object') {
    const proto = Object.getPrototypeOf(raw);
    if (proto !== null && proto !== Object.prototype) {
      throw new Error('user engines file carries a forbidden __proto__ key; fail-closed');
    }
    if (Object.prototype.hasOwnProperty.call(raw, '__proto__')) {
      throw new Error('user engines file carries a forbidden __proto__ key; fail-closed');
    }
  }
}

/**
 * Parse the raw user engines file. Fail-closed: any structural violation
 * (unknown key, wrong kind, missing capability) rejects the WHOLE file with
 * an explicit message — a half-trusted engine list is worse than none.
 */
export function parseUserEnginesFile(raw: unknown): UserEnginesFile {
  assertNoForbiddenKeys(raw);
  const parsed = userEnginesFileSchema.parse(raw);
  return { engines: parsed.engines, dockerImage: parsed.dockerImage ?? null };
}

/** Backward-compatible view: just the declarative engines (P7.d consumers). */
export function parseUserEnginesConfig(raw: unknown): readonly DeclarativeEngineDefinition[] {
  return parseUserEnginesFile(raw).engines;
}

/**
 * Read the user engines file from disk. Absent file -> an empty, imageless
 * configuration (legitimate: built-ins + the default sandbox image);
 * present-but-invalid -> throw (the composition degrades explicitly,
 * built-ins survive).
 */
export function readUserEnginesFile(configPath: string, io: UserEnginesIo = defaultIo): UserEnginesFile {
  if (!io.exists(configPath)) {
    return { engines: [], dockerImage: null };
  }
  const raw = JSON.parse(io.read(configPath)) as unknown;
  return parseUserEnginesFile(raw);
}

/** Backward-compatible view: just the declarative engines (P7.d consumers). */
export function readUserEnginesConfig(
  configPath: string,
  io: UserEnginesIo = defaultIo,
): readonly DeclarativeEngineDefinition[] {
  return readUserEnginesFile(configPath, io).engines;
}
