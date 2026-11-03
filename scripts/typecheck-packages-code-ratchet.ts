import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGES_CODE_ROOT = path.join(repoRoot, 'packages', 'code', 'cli');
const BASELINE_PATH = path.join(repoRoot, 'docs', 'architecture', 'packages-code-typecheck-baseline.json');
const TSC_ENTRY = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');

const update = process.argv.includes('--update');
const jsonOutput = process.argv.includes('--json');

interface TypecheckBaseline {
  schemaVersion: number;
  updatedAt: string;
  intent: string;
  errorCount: number;
  project: 'packages/code';
}

function readBaseline(): TypecheckBaseline | null {
  if (!fs.existsSync(BASELINE_PATH)) return null;
  return JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8')) as TypecheckBaseline;
}

function writeBaseline(errorCount: number): void {
  const baseline: TypecheckBaseline = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    intent: 'Typecheck debt ratchet for packages/code. Error count must not increase.',
    errorCount,
    project: 'packages/code',
  };
  fs.mkdirSync(path.dirname(BASELINE_PATH), { recursive: true });
  fs.writeFileSync(BASELINE_PATH, `${JSON.stringify(baseline, null, 2)}\n`);
}

function countTypeErrors(): number {
  const tsconfigPath = path.join(PACKAGES_CODE_ROOT, 'tsconfig.json');
  if (!fs.existsSync(tsconfigPath)) {
    console.log('[typecheck:packages-code] No tsconfig.json found, skipping.');
    return 0;
  }

  const result = spawnSync(
    process.execPath,
    ['--max-old-space-size=8192', TSC_ENTRY, '-p', tsconfigPath, '--noEmit', '--pretty', 'false'],
    { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );

  if (result.error) throw result.error;
  if (result.status !== 0 && result.status !== 1 && result.status !== 2) {
    throw new Error(`tsc exited abnormally (status ${result.status}, signal ${result.signal})`);
  }

  const matches = `${result.stdout}\n${result.stderr}`.match(/error TS\d+:/g);
  return matches ? matches.length : 0;
}

const current = countTypeErrors();
const baseline = readBaseline();

if (update) {
  writeBaseline(current);
  console.log(`[typecheck:packages-code] baseline updated to ${current} errors.`);
  process.exit(0);
}

if (!baseline) {
  console.error('No baseline found. Run `npm run typecheck:packages-code:ratchet -- --update` to create it.');
  process.exit(1);
}

if (current > baseline.errorCount) {
  console.error(
    `[typecheck:packages-code] Type debt grew: ${current} errors (baseline ${baseline.errorCount}, +${current - baseline.errorCount}).`,
  );
  process.exit(1);
}

if (current < baseline.errorCount) {
  console.log(
    `[typecheck:packages-code] Type debt shrank: ${current} errors (baseline ${baseline.errorCount}, -${baseline.errorCount - current}).`,
  );
  console.log('Run `npm run typecheck:packages-code:ratchet -- --update` to lock the gain in.');
  process.exit(0);
}

console.log(`[typecheck:packages-code] Type debt unchanged at ${current} errors (baseline ${baseline.errorCount}).`);