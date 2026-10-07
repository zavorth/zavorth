/**
 * Anti-false-positive lock for the historical regex implementation.
 *
 * That implementation used `...` as if it were a TypeScript rest token. In a JavaScript regex
 * `...` means "any three characters", so it scanned substring windows instead of syntax. Its
 * clearest symptom was reporting `import type Database from "better-sqlite3"` as importing a
 * symbol named `abase`.
 *
 * Every import shape below must produce ZERO findings.
 */
import type Database from 'better-sqlite3';
import BetterSqlite3Default from 'better-sqlite3';
import * as namespaceImport from './local.js';
import { aliased as renamed } from './local.js';
import { summarize } from './chain.js';

export type ExternalQuery = Database.Database;

export type ExternalHandle = InstanceType<typeof BetterSqlite3Default>;

function acceptsHandle(handle: ExternalHandle): string {
  return String(handle);
}

export function readRows(db: ExternalQuery): unknown {
  return db.prepare('select 1').all();
}

export function openDefault(path: string): unknown {
  return new BetterSqlite3Default(path);
}

export function readViaNamespace(): string {
  return namespaceImport.localTarget();
}

export function readViaAlias(): string {
  return renamed('aliased');
}

export async function readViaDynamicImport(): Promise<string> {
  const loaded = await import('./local.js');
  return loaded.localTarget();
}

async function main(): Promise<void> {
  const db = { prepare: (sql: string) => ({ all: () => [sql] }) } as unknown as ExternalQuery;
  console.log(
    String(readRows(db)),
    String(openDefault('x')),
    readViaNamespace(),
    readViaAlias(),
    await readViaDynamicImport(),
    summarize('probe'),
    acceptsHandle(openDefault('y') as ExternalHandle),
  );
}

void main();