/**
 * Generates `bin/lib/cli-commands.json` from the agent-runtime
 * LazyCommandRegistry so the native bin capability table can never drift
 * from the command surface it delegates to.
 *
 *   npx tsx scripts/generate-cli-command-table.ts          (write the table)
 *   npx tsx scripts/generate-cli-command-table.ts --check  (verify, exit 1 on drift)
 *
 * The registry only registers descriptors (dynamic imports stay deferred),
 * so building the table has no runtime side effects.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LazyCommandRegistry } from '../src/presentation/cli/registry/LazyCommandRegistry.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const targetPath = path.join(projectRoot, 'bin', 'lib', 'cli-commands.json');

function buildTable(): string {
  const schema = LazyCommandRegistry.getInstance().exportSchema();
  return `${JSON.stringify(schema, null, 2)}\n`;
}

const table = buildTable();

if (process.argv.includes('--check')) {
  // Normalize CRLF so Windows checkouts with core.autocrlf never false-fail
  // the byte comparison against the LF-normalized generated table.
  const current = fs.existsSync(targetPath)
    ? fs.readFileSync(targetPath, 'utf8').replace(/\r\n/g, '\n')
    : null;
  if (current !== table) {
    console.error(
      '[cli-commands] FAIL: bin/lib/cli-commands.json is out of sync with LazyCommandRegistry. ' +
        'Run: npx tsx scripts/generate-cli-command-table.ts',
    );
    process.exit(1);
  }
  console.log('[cli-commands] OK: bin/lib/cli-commands.json matches LazyCommandRegistry.');
  process.exit(0);
}

fs.writeFileSync(targetPath, table);
console.log(`[cli-commands] wrote ${path.relative(projectRoot, targetPath)}.`);
