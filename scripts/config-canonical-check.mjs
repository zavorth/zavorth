import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configDir = path.join(repoRoot, 'config');

/**
 * Config-canonical gate: every config/*.json must parse. A torn config file
 * (one bad bracket) once reached a commit because unit tests stub their
 * loaders - this gate makes the real files un-skippable.
 */
const failures = [];
let checked = 0;
for (const entry of readdirSync(configDir)) {
  if (!entry.endsWith('.json')) continue;
  checked += 1;
  const file = path.join(configDir, entry);
  try {
    JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    failures.push(`${entry}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (failures.length > 0) {
  console.error(`Config-canonical check FAILED: ${failures.length} of ${checked} file(s).`);
  for (const failure of failures) console.error(`  ${failure}`);
  process.exit(1);
}

console.log(`Config-canonical check passed: ${checked} JSON file(s) parse cleanly.`);
