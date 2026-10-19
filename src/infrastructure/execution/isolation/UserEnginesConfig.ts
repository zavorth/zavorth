import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import type { DeclarativeEngineDefinition } from './DeclarativeCliIsolationRuntimeAdapter.js';
import { declarativeEngineDefinitionSchema } from './DeclarativeCliIsolationRuntimeAdapter.js';

export const userEnginesFileSchema = z
  .object({
    engines: z.array(declarativeEngineDefinitionSchema),
  })
  .strict();

export interface UserEnginesFile {
  readonly engines: readonly DeclarativeEngineDefinition[];
}

export interface UserEnginesIo {
  readonly exists: (path: string) => boolean;
  readonly read: (path: string) => string;
}

const defaultIo: UserEnginesIo = {
  exists: (path) => existsSync(path),
  read: (path) => readFileSync(path, 'utf8'),
};

/**
 * Parse the raw user engines file. Fail-closed: any structural violation
 * (unknown key, wrong kind, missing capability) rejects the WHOLE file with
 * an explicit message — a half-trusted engine list is worse than none.
 */
export function parseUserEnginesConfig(raw: unknown): readonly DeclarativeEngineDefinition[] {
  if (raw && typeof raw === 'object') {
    const proto = Object.getPrototypeOf(raw);
    if (proto !== null && proto !== Object.prototype) {
      throw new Error('user engines file carries a forbidden __proto__ key; fail-closed');
    }
    if (Object.prototype.hasOwnProperty.call(raw, '__proto__')) {
      throw new Error('user engines file carries a forbidden __proto__ key; fail-closed');
    }
  }
  const parsed = userEnginesFileSchema.parse(raw);
  return parsed.engines;
}

/**
 * Read the user-declared engines from disk. Absent file -> an empty list
 * (zero user engines is a legitimate configuration); present-but-invalid
 * -> throw (the composition degrades explicitly, built-ins survive).
 */
export function readUserEnginesConfig(
  configPath: string,
  io: UserEnginesIo = defaultIo,
): readonly DeclarativeEngineDefinition[] {
  if (!io.exists(configPath)) {
    return [];
  }
  const raw = JSON.parse(io.read(configPath)) as unknown;
  return parseUserEnginesConfig(raw);
}
