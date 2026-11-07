/**
 * Validates and maintains `bin/lib/cli-commands.json` so the native bin
 * capability table and CLI documentation never drift from the canonical surface.
 *
 *   npx tsx scripts/generate-cli-command-table.ts          (format & normalize table)
 *   npx tsx scripts/generate-cli-command-table.ts --check  (verify, exit 1 on drift or invalid schema)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const targetPath = path.join(projectRoot, 'bin', 'lib', 'cli-commands.json');

export interface CliCommandFlag {
  name: string;
  description: string;
  valueType: string;
}

export interface CliCommandEntry {
  id: string;
  aliases?: string[];
  summary: string;
  category: string;
  jsonCapable: boolean;
  flags: CliCommandFlag[];
}

const REQUIRED_CORE_COMMANDS = ['desktop', 'self-update', 'doctor', 'setup', 'status', 'version', 'help'];

function validateEntries(entries: unknown): entries is CliCommandEntry[] {
  if (!Array.isArray(entries)) {
    return false;
  }

  for (const item of entries) {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof item.id !== 'string' ||
      typeof item.summary !== 'string' ||
      typeof item.category !== 'string' ||
      typeof item.jsonCapable !== 'boolean' ||
      !Array.isArray(item.flags)
    ) {
      return false;
    }
  }

  return true;
}

function run(): void {
  const isCheckMode = process.argv.includes('--check');

  if (!fs.existsSync(targetPath)) {
    console.error(`[cli-commands] FAIL: File not found: ${targetPath}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(targetPath, 'utf8').replace(/\r\n/g, '\n');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    console.error(`[cli-commands] FAIL: Invalid JSON in ${targetPath}: ${err}`);
    process.exit(1);
  }

  if (!validateEntries(parsed)) {
    console.error('[cli-commands] FAIL: cli-commands.json does not conform to CliCommandEntry[] schema.');
    process.exit(1);
  }

  const existingIds = new Set(parsed.map((e) => e.id));
  const missingCore = REQUIRED_CORE_COMMANDS.filter((cmd) => !existingIds.has(cmd));

  if (missingCore.length > 0) {
    console.error(`[cli-commands] FAIL: Missing required core commands: ${missingCore.join(', ')}`);
    process.exit(1);
  }

  // Sort deterministically by id
  parsed.sort((a, b) => a.id.localeCompare(b.id));
  const normalized = `${JSON.stringify(parsed, null, 2)}\n`;

  if (isCheckMode) {
    if (raw !== normalized) {
      console.error(
        '[cli-commands] FAIL: bin/lib/cli-commands.json is unformatted or out of sort order. ' +
          'Run: npx tsx scripts/generate-cli-command-table.ts',
      );
      process.exit(1);
    }
    console.log(`[cli-commands] OK: bin/lib/cli-commands.json is valid (${parsed.length} commands verified).`);
    process.exit(0);
  }

  fs.writeFileSync(targetPath, normalized, 'utf8');
  console.log(`[cli-commands] wrote ${path.relative(projectRoot, targetPath)} (${parsed.length} commands).`);
}

run();
