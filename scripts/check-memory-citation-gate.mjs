import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'url';

/**
 * The memory plane stores a fact only with the evidence that justifies it.
 * This gate keeps that invariant true: a write path that forgets the
 * citation fails the build instead of shipping an uncited fact.
 *
 * The rule is scoped to the statements that write the fact. A statement that
 * only moves the row around (a recall counter, a soft delete, a relocation
 * between scopes) does not change what the fact says, so it keeps the
 * citation the row already carries.
 */

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const read = (relative) => fs.readFileSync(path.join(rootDir, relative), 'utf8');

const failures = [];

const canonicalRelative = 'src/domain/memory/domain/MemoryCitation.ts';
const canonical = read(canonicalRelative);
for (const symbol of ['validateMemoryCitation', 'createMemoryCitation', 'MissingMemoryCitationError']) {
  if (!canonical.includes(symbol)) {
    failures.push(`${canonicalRelative} must export ${symbol}`);
  }
}

const portRelative = 'src/domain/memory/domain/ports/IMemoryBackend.ts';
const port = read(portRelative);
if (!/export type MemoryWriteOptions = \{[\s\S]*?\n\s*citation: MemoryCitation;/.test(port)) {
  failures.push(`${portRelative}: MemoryWriteOptions must require a citation`);
}

const serviceRelative = 'src/domain/memory/infrastructure/persistence/MemoryService.ts';
const service = read(serviceRelative);
if (!/export type MemoryRememberOptions = \{[\s\S]*?\n\s*citation: MemoryCitation;/.test(service)) {
  failures.push(`${serviceRelative}: MemoryRememberOptions must require a citation`);
}

for (const table of ['user_memory', 'user_memory_history']) {
  const ddl = new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\([\\s\\S]*?citation_json TEXT NOT NULL`);
  if (!ddl.test(service)) {
    failures.push(`${serviceRelative}: the ${table} table must require citation_json`);
  }
}

const rememberBody = service.slice(service.indexOf('public async remember('));
const rememberWrite = rememberBody.search(/INSERT INTO user_memory|UPDATE user_memory/);
const rememberValidate = rememberBody.indexOf('validateMemoryCitation(');
if (rememberValidate < 0) {
  failures.push(`${serviceRelative}: remember() must validate the citation`);
} else if (rememberWrite >= 0 && rememberValidate > rememberWrite) {
  failures.push(`${serviceRelative}: remember() must validate the citation before it writes`);
}

const mem0Relative = 'src/domain/memory/infrastructure/persistence/Mem0MemoryBackend.ts';
const mem0 = read(mem0Relative);
const mem0Body = mem0.slice(mem0.indexOf('public async addMemoryRecord('));
const mem0Write = mem0Body.indexOf('client.add');
const mem0Validate = mem0Body.indexOf('validateMemoryCitation(');
if (mem0Validate < 0) {
  failures.push(`${mem0Relative}: addMemoryRecord() must validate the citation`);
} else if (mem0Write >= 0 && mem0Validate > mem0Write) {
  failures.push(`${mem0Relative}: addMemoryRecord() must validate the citation before the remote write`);
}

/** The columns that carry the fact itself. */
const FACT_COLUMNS = /\b(value|category|key)\s*=/i;

/** The columns an UPDATE assigns, without the predicates of its WHERE clause. */
const assignedColumns = (statement) => {
  const set = statement.slice(statement.search(/\bSET\b/i) + 3);
  const where = set.search(/\bWHERE\b/i);
  return where >= 0 ? set.slice(0, where) : set;
};

function collectSourceFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const srcDir = path.join(rootDir, 'src');
for (const file of collectSourceFiles(srcDir)) {
  const relative = path.relative(rootDir, file).replaceAll('\\', '/');
  const content = fs.readFileSync(file, 'utf8');
  for (const match of content.matchAll(/(INSERT INTO|UPDATE)\s+(user_memory|user_memory_history)\b([\s\S]*?)(?:;|')/gi)) {
    const statement = match[0];
    const verb = match[1].toUpperCase();
    const table = match[2];
    if (verb === 'UPDATE' && !FACT_COLUMNS.test(assignedColumns(statement))) {
      // The statement does not change the fact: it counts a recall, marks a
      // deletion or moves the row between scopes.
      continue;
    }
    if (!/citation_json/.test(statement)) {
      failures.push(`${relative}: the "${verb} ${table}" statement must write citation_json`);
    }
  }
}

if (failures.length > 0) {
  console.error('[FAIL] check-memory-citation-gate: a memory write can bypass the citation gate\n');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log('[PASS] check-memory-citation-gate: every durable memory write carries a provenance citation.');
