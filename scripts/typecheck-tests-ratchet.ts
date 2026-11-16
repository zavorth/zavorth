import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const BASELINE_PATH = path.resolve(import.meta.dirname, 'typecheck-tests-baseline.json');
const TSC_ENTRY = path.resolve(import.meta.dirname, '..', 'node_modules', 'typescript', 'bin', 'tsc');
const DEFAULT_MAX_OLD_SPACE_SIZE_MB = 4096;
const MIN_MAX_OLD_SPACE_SIZE_MB = 512;
const MAX_MAX_OLD_SPACE_SIZE_MB = 8192;

function resolveMaxOldSpaceSizeMb(): number {
  const rawValue = process.env.ZAVORTH_TSC_MAX_OLD_SPACE_SIZE?.trim();
  if (!rawValue) {
    return DEFAULT_MAX_OLD_SPACE_SIZE_MB;
  }

  const parsed = Number(rawValue);
  if (
    !Number.isSafeInteger(parsed)
    || parsed < MIN_MAX_OLD_SPACE_SIZE_MB
    || parsed > MAX_MAX_OLD_SPACE_SIZE_MB
  ) {
    throw new Error(
      `ZAVORTH_TSC_MAX_OLD_SPACE_SIZE must be an integer between ` +
      `${MIN_MAX_OLD_SPACE_SIZE_MB} and ${MAX_MAX_OLD_SPACE_SIZE_MB} MB.`,
    );
  }
  return parsed;
}

interface TypecheckTestsBaseline {
  errorCount: number;
  updatedAt: string;
}

function readBaseline(): TypecheckTestsBaseline | null {
  if (!fs.existsSync(BASELINE_PATH)) {
    return null;
  }
  const parsed = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8')) as TypecheckTestsBaseline;
  if (typeof parsed.errorCount !== 'number' || typeof parsed.updatedAt !== 'string') {
    throw new Error('typecheck-tests-baseline.json must contain numeric errorCount and string updatedAt.');
  }
  return parsed;
}

function writeBaseline(errorCount: number): void {
  const baseline: TypecheckTestsBaseline = { errorCount, updatedAt: new Date().toISOString() };
  fs.writeFileSync(BASELINE_PATH, `${JSON.stringify(baseline, null, 2)}\n`);
}

function countTypeErrors(): number {
  const result = spawnSync(
    process.execPath,
    [
      `--max-old-space-size=${resolveMaxOldSpaceSizeMb()}`,
      TSC_ENTRY,
      '-p',
      'tsconfig.typecheck.json',
      '--noEmit',
      '--pretty',
      'false',
    ],
    { cwd: path.resolve(import.meta.dirname, '..'), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0 && result.status !== 1 && result.status !== 2) {
    throw new Error(
      `tsc exited abnormally (status ${result.status}, signal ${result.signal}); ` +
        'refusing to count errors from a broken run.',
    );
  }
  const matches = `${result.stdout}\n${result.stderr}`.match(/error TS\d+:/g);
  return matches ? matches.length : 0;
}

const updateRequested = process.argv.includes('--update');
const current = countTypeErrors();
const baseline = readBaseline();

if (updateRequested) {
  writeBaseline(current);
  console.log(`typecheck:tests baseline updated to ${current} errors.`);
  process.exit(0);
}

if (!baseline) {
  console.error('No baseline found. Run `npm run typecheck:tests:ratchet -- --update` once to create it.');
  process.exit(1);
}

if (current > baseline.errorCount) {
  console.error(
    `Type test debt grew: ${current} errors (baseline ${baseline.errorCount}, ` +
      `+${current - baseline.errorCount}). Fix the new type errors or justify and update the baseline.`,
  );
  process.exit(1);
}

if (current < baseline.errorCount) {
  console.log(
    `Type test debt shrank: ${current} errors (baseline ${baseline.errorCount}, ` +
      `-${baseline.errorCount - current}). Run \`npm run typecheck:tests:ratchet -- --update\` to lock the gain in.`,
  );
  process.exit(0);
}

console.log(`Type test debt unchanged at ${current} errors (baseline ${baseline.errorCount}).`);
