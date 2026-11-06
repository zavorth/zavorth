/**
 * The schema receipt of the memory plane.
 *
 * The receipt is not a description of the schema: it is the schema, read
 * back from the engine that created it, with the invariants the memory plane
 * depends on checked against the engine itself.
 *
 * A receipt that a human wrote proves nothing — the schema can drift the
 * day after the document. A receipt that the engine produces proves the
 * schema as it is, and it fails the build when an invariant breaks.
 *
 *   npx tsx scripts/memory-schema-receipt.ts            (verify, exit 1 on drift)
 *   npx tsx scripts/memory-schema-receipt.ts --write    (rewrite the receipt)
 *
 * The schema is built in a private in-memory database: the receipt never
 * touches the plane of the operator, and it never reads the old data.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MemoryService } from '../src/domain/memory/infrastructure/persistence/MemoryService.js';
import { SqliteMemoryDatabase } from '../src/domain/memory/infrastructure/persistence/SqliteMemoryDatabase.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const receiptPath = path.join(projectRoot, 'docs', 'memory-schema-receipt.md');

/** The tables the memory plane owns, and the ones it reads back. */
const TABLES = ['user_memory', 'user_memory_history'] as const;

/**
 * Every table the plane is allowed to own.
 *
 * The list is exhaustive on purpose: the receipt proves the plane has a
 * single owner by checking that the engine holds *exactly* these tables and
 * nothing else. A second store, wherever it comes from and whatever it is
 * called, breaks the invariant without the receipt having to name it.
 */
const OWNED_TABLES = ['user_memory', 'user_memory_history', 'mcc_nodes', 'mcc_edges'] as const;

/** Tables SQLite owns itself; they are not part of the plane. */
const ENGINE_TABLES = ['sqlite_sequence'] as const;

type Column = {
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
  pk: number;
};

type IndexRow = {
  name: string;
  tbl_name: string;
  sql: string | null;
};

type TableRow = {
  name: string;
  sql: string | null;
};

/**
 * The invariants of the plane, checked against the engine.
 *
 * Each one is a promise the code makes to the rest of the system:
 * - a fact without a scope cannot exist;
 * - a fact is unique inside its scope, and two scopes may hold the same key;
 * - a scoped read is served by an index, not by a scan;
 * - the history keeps the belonging of the row it replaced.
 */
type Invariant = {
  readonly id: string;
  readonly statement: string;
  readonly holds: (facts: SchemaFacts) => boolean;
};

type SchemaFacts = {
  readonly columnsByTable: ReadonlyMap<string, readonly Column[]>;
  readonly indexesByTable: ReadonlyMap<string, readonly IndexRow[]>;
  readonly tableSql: ReadonlyMap<string, string>;
  readonly tables: readonly string[];
};

const isNotNull = (facts: SchemaFacts, table: string, column: string): boolean => {
  const found = (facts.columnsByTable.get(table) ?? []).find((entry) => entry.name === column);
  return Boolean(found && found.notnull === 1);
};

const indexSql = (facts: SchemaFacts, table: string): readonly string[] =>
  (facts.indexesByTable.get(table) ?? [])
    .map((index) => index.sql)
    .filter((sql): sql is string => typeof sql === 'string');

const INVARIANTS: readonly Invariant[] = [
  {
    id: 'scope-not-null',
    statement: 'A fact cannot exist without a scope: `scope_id` is NOT NULL.',
    holds: (facts) => isNotNull(facts, 'user_memory', 'scope_id'),
  },
  {
    id: 'scope-identity-not-null',
    statement: 'The identity a fact belongs to is mandatory: `scope_identity` is NOT NULL.',
    holds: (facts) => isNotNull(facts, 'user_memory', 'scope_identity'),
  },
  {
    id: 'scope-label-not-null',
    statement: 'The display label is present on every fact: `scope_label` is NOT NULL.',
    holds: (facts) => isNotNull(facts, 'user_memory', 'scope_label'),
  },
  {
    id: 'history-scope-not-null',
    statement: 'A superseded version keeps its belonging: `user_memory_history.scope_id` is NOT NULL.',
    holds: (facts) => isNotNull(facts, 'user_memory_history', 'scope_id'),
  },
  {
    id: 'layer-not-null',
    statement: 'Every fact belongs to a layer: `layer` is NOT NULL with a default.',
    holds: (facts) => {
      const column = (facts.columnsByTable.get('user_memory') ?? []).find(
        (entry) => entry.name === 'layer',
      );
      return Boolean(column && column.notnull === 1 && column.dflt_value);
    },
  },
  {
    id: 'recall-count-not-null',
    statement: 'Importance is earned, never declared: `recall_count` is NOT NULL with a default.',
    holds: (facts) => {
      const column = (facts.columnsByTable.get('user_memory') ?? []).find(
        (entry) => entry.name === 'recall_count',
      );
      return Boolean(column && column.notnull === 1 && column.dflt_value);
    },
  },
  {
    id: 'last-recall-nullable',
    statement:
      'The last use is recorded when it happens and unknown when it never did: `last_recalled_at` is nullable with no default.',
    holds: (facts) => {
      const column = (facts.columnsByTable.get('user_memory') ?? []).find(
        (entry) => entry.name === 'last_recalled_at',
      );
      return Boolean(column && column.notnull === 0 && !column.dflt_value);
    },
  },
  {
    id: 'unique-per-scope',
    statement:
      'A key is unique inside its scope and free to repeat across scopes: UNIQUE(user_id, scope_id, key).',
    holds: (facts) => {
      const sql = facts.tableSql.get('user_memory') ?? '';
      return /UNIQUE\s*\(\s*user_id\s*,\s*scope_id\s*,\s*key\s*\)/iu.test(sql);
    },
  },
  {
    id: 'scoped-index',
    statement: 'A scoped read is served by an index that carries the scope.',
    holds: (facts) =>
      indexSql(facts, 'user_memory').some((sql) => sql.includes('scope_id')),
  },
  {
    id: 'history-scoped-index',
    statement: 'The history is queried by scope, so it carries a scoped index.',
    holds: (facts) =>
      indexSql(facts, 'user_memory_history').some((sql) => sql.includes('scope_id')),
  },
  {
    id: 'single-owner',
    statement:
      'The plane has one owner: the engine holds exactly the tables it owns and no second store.',
    holds: (facts) => {
      const engineTables = new Set<string>(ENGINE_TABLES);
      const owned = facts.tables.filter((table) => !engineTables.has(table));
      const expected = new Set<string>(OWNED_TABLES);
      return owned.length === expected.size && owned.every((table) => expected.has(table));
    },
  },
];

/** Builds the schema in a private database and reads it back from the engine. */
async function collectFacts(): Promise<SchemaFacts> {
  const database = new SqliteMemoryDatabase();
  const memory = new MemoryService({ db: database });
  await memory.init();

  const raw = database.raw;
  const tables = raw
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all() as { name: string }[];
  const tableRows = raw
    .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'")
    .all() as TableRow[];
  const indexRows = raw
    .prepare("SELECT name, tbl_name, sql FROM sqlite_master WHERE type = 'index'")
    .all() as IndexRow[];

  const columnsByTable = new Map<string, readonly Column[]>();
  for (const table of TABLES) {
    const columns = raw.prepare(`PRAGMA table_info(${table})`).all() as Column[];
    columnsByTable.set(table, columns);
  }

  const indexesByTable = new Map<string, readonly IndexRow[]>();
  for (const table of TABLES) {
    indexesByTable.set(
      table,
      indexRows.filter((index) => index.tbl_name === table),
    );
  }

  const tableSql = new Map<string, string>();
  for (const row of tableRows) {
    if (row.sql) {
      tableSql.set(row.name, row.sql);
    }
  }

  raw.close();

  return {
    columnsByTable,
    indexesByTable,
    tableSql,
    tables: tables.map((table) => table.name),
  };
}

const formatColumns = (facts: SchemaFacts, table: string): string[] => {
  const rows = (facts.columnsByTable.get(table) ?? []).map((column) => {
    const flags = [
      column.pk === 1 ? 'PK' : '',
      column.notnull === 1 ? 'NOT NULL' : '',
      column.dflt_value ? `DEFAULT ${column.dflt_value}` : '',
    ].filter(Boolean);
    return `| \`${column.name}\` | \`${column.type}\` | ${flags.join(' ') || '—'} |`;
  });
  return [
    '| Column | Type | Constraints |',
    '|---|---|---|',
    ...rows,
  ];
};

const formatIndexes = (facts: SchemaFacts, table: string): string[] => {
  const rows = (facts.indexesByTable.get(table) ?? [])
    .filter((index) => typeof index.sql === 'string')
    .map((index) => `| \`${index.name}\` | \`${index.sql}\` |`);
  return ['| Index | Definition |', '|---|---|', ...rows];
};

const renderReceipt = (facts: SchemaFacts, checkedAt: string): string => {
  const lines: string[] = [];
  lines.push('# Schema receipt — the memory plane');
  lines.push('');
  lines.push('> This file is **generated** by `scripts/memory-schema-receipt.ts` and verified');
  lines.push('> against the engine on every run. Do not edit it by hand: edit the schema in');
  lines.push('> `src/domain/memory/infrastructure/persistence/MemoryService.ts` and regenerate.');
  lines.push('>');
  lines.push('> Regenerate: `npm run memory:schema:receipt -- --write`');
  lines.push('> Verify:    `npm run memory:schema:receipt`');
  lines.push('');
  lines.push(`- Schema read back from SQLite at: \`${checkedAt}\``);
  lines.push(`- Tables the plane owns: ${OWNED_TABLES.join(', ')}`);
  lines.push(
    '- A table outside that list is a second owner of the facts and breaks the `single-owner` invariant.',
  );
  lines.push('');
  lines.push('## Invariants');
  lines.push('');
  lines.push('| Invariant | Promise | Status |');
  lines.push('|---|---|---|');
  for (const invariant of INVARIANTS) {
    const holds = invariant.holds(facts);
    lines.push(`| \`${invariant.id}\` | ${invariant.statement} | ${holds ? 'holds' : '**BROKEN**'} |`);
  }
  lines.push('');
  for (const table of TABLES) {
    lines.push(`## \`${table}\``);
    lines.push('');
    lines.push(...formatColumns(facts, table));
    lines.push('');
    lines.push(...formatIndexes(facts, table));
    lines.push('');
  }
  lines.push('## Why the table is recreated instead of migrated');
  lines.push('');
  lines.push('The scope columns are part of the identity contract, so the schema is');
  lines.push('recreated rather than altered:');
  lines.push('');
  lines.push('- a row without a scope must not be able to exist, and `ALTER TABLE` cannot make');
  lines.push('  a column `NOT NULL` on a table that already holds rows without one;');
  lines.push('- the previous `(user_id, key)` uniqueness silently collapsed different scopes');
  lines.push('  onto the same key, so the old index had to go;');
  lines.push('- the launch starts with an empty memory, so there is no data worth migrating.');
  lines.push('');
  lines.push('Reversal is `git revert` plus recreating the database. There is no migration');
  lines.push('code to maintain, and no compatibility path left behind.');
  lines.push('');
  return `${lines.join('\n')}\n`;
};

const main = async (): Promise<number> => {
  const facts = await collectFacts();
  const broken = INVARIANTS.filter((invariant) => !invariant.holds(facts));
  const checkedAt = new Date().toISOString();
  const receipt = renderReceipt(facts, checkedAt);

  if (broken.length > 0) {
    console.error('[memory-schema-receipt] FAIL: the schema no longer holds the plane.');
    for (const invariant of broken) {
      console.error(`  - ${invariant.id}: ${invariant.statement}`);
    }
    console.error(
      `[memory-schema-receipt] ${broken.length} broken invariant(s) of ${INVARIANTS.length}.`,
    );
    return 1;
  }

  const write = process.argv.includes('--write');
  if (write) {
    fs.writeFileSync(receiptPath, receipt, 'utf8');
    console.log(`[memory-schema-receipt] OK: ${INVARIANTS.length} invariants hold; receipt written.`);
    return 0;
  }

  const existing = fs.existsSync(receiptPath) ? fs.readFileSync(receiptPath, 'utf8') : '';
  if (!existing) {
    console.error('[memory-schema-receipt] FAIL: the receipt does not exist.');
    console.error('  Run: npm run memory:schema:receipt -- --write');
    return 1;
  }

  // The receipt carries a timestamp, so the comparison is structural: every
  // section that describes the schema must match the engine byte for byte.
  //
  // The line endings are normalized before the comparison: git checks the
  // receipt out with the endings of the platform, and a receipt that was
  // verified on Linux must not fail on the Windows desk of the operator for
  // a difference that describes no change of the schema.
  const withoutTimestamp = (text: string): string =>
    text
      .replace(/- Schema read back from SQLite at: `[^`]*`/u, '- Schema read back from SQLite at: `<time>`')
      .replace(/\r\n/gu, '\n');
  if (withoutTimestamp(existing) !== withoutTimestamp(receipt)) {
    console.error('[memory-schema-receipt] FAIL: the receipt is out of date.');
    console.error('  The schema changed and the receipt was not regenerated.');
    console.error('  Run: npm run memory:schema:receipt -- --write');
    return 1;
  }

  console.log(
    `[memory-schema-receipt] OK: ${INVARIANTS.length} invariants hold and the receipt matches the schema.`,
  );
  return 0;
};

main()
  .then((code) => {
    process.exit(code);
  })
  .catch((error: unknown) => {
    console.error('[memory-schema-receipt] FAIL: the receipt could not be produced.');
    console.error(error);
    process.exit(1);
  });
