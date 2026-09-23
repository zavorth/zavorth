#!/usr/bin/env node
/**
 * Placeholder-parity gate for the product locale pair (en/pt).
 *
 * Every shared string entry between the English source and the Portuguese
 * translation must carry the exact same placeholder tokens ({count},
 * {{baseUrl}}, <endpoint>, %s...) on both sides, in the same amounts.
 * Machine-translated drift is the most common corruption this catches.
 *
 * Surfaces (mirrors i18n:check scope):
 * - canonical catalogs: src/services/localization/catalogs/{en,pt}.ts
 * - legacy namespace catalogs: src/services/localization/catalogs/legacy/{en,pt}.ts
 * - materialized gateway surface: src/ai-gateway/i18n/messages/{en,pt}.json
 *
 * The validator itself lives in TypeScript
 * (src/services/localization/placeholder-validator.ts) and is loaded through
 * the tsx runner so this gate shares the exact runtime enforcement logic.
 *
 * Usage:
 *   node scripts/i18n-placeholder-check.mjs
 *   node scripts/i18n-placeholder-check.mjs --json
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const VALIDATOR_PATH = path.join(ROOT, 'src', 'services', 'localization', 'placeholder-validator.ts');
const LOADER_DIR = path.join(ROOT, '.tmp', 'i18n-placeholder-check');

const SURFACES = [
  {
    name: 'canonical catalogs',
    source: path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'en.ts'),
    target: path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'pt.ts'),
  },
  {
    name: 'legacy namespaces',
    source: path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'legacy', 'en.ts'),
    target: path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'legacy', 'pt.ts'),
  },
  {
    name: 'gateway surface',
    source: path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'gateway', 'messages', 'en.json'),
    target: path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'gateway', 'messages', 'pt.json'),
  },
];

const wantJson = process.argv.includes('--json');

/**
 * Generate the tsx-run checker module that loads one surface pair plus the
 * TypeScript validator and prints violations as JSON. Regenerated on every
 * run; .tmp is disposable workspace.
 */
function ensureChecker() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const checkerPath = path.join(LOADER_DIR, 'pair-checker.mjs');
  const checker = [
    "import { pathToFileURL } from 'node:url';",
    "import { readFileSync } from 'node:fs';",
    "const load = async (filePath) => {",
    "  if (filePath.endsWith('.json')) return JSON.parse(readFileSync(filePath, 'utf8'));",
    "  const mod = await import(pathToFileURL(filePath).href);",
    "  return Object.values(mod).find((v) => v && typeof v === 'object');",
    "};",
    "const { collectPlaceholderViolations } = await import(",
    "  pathToFileURL(process.env.I18N_PHC_VALIDATOR_PATH).href,",
    ");",
    "const source = (await load(process.env.I18N_PHC_SOURCE_PATH)) ?? {};",
    "const target = await load(process.env.I18N_PHC_TARGET_PATH);",
    "const violations = collectPlaceholderViolations(source, target);",
    "console.log(JSON.stringify({ violations }));",
    '',
  ].join('\n');
  fs.writeFileSync(checkerPath, checker);
  return checkerPath;
}

function checkSurface(checkerPath, surface) {
  if (!fs.existsSync(surface.source) || !fs.existsSync(surface.target)) {
    return { surface: surface.name, error: 'source or target file missing', violations: [] };
  }
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), checkerPath],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        I18N_PHC_VALIDATOR_PATH: VALIDATOR_PATH,
        I18N_PHC_SOURCE_PATH: surface.source,
        I18N_PHC_TARGET_PATH: surface.target,
      },
    },
  );
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || `exit ${result.status}`).slice(0, 400);
    return { surface: surface.name, error: detail, violations: [] };
  }
  try {
    const parsed = JSON.parse(result.stdout);
    return { surface: surface.name, error: null, violations: parsed.violations };
  } catch (err) {
    return {
      surface: surface.name,
      error: `pair report parse failed: ${err instanceof Error ? err.message : String(err)}`,
      violations: [],
    };
  }
}

function main() {
  const checkerPath = ensureChecker();
  const results = SURFACES.map((surface) => checkSurface(checkerPath, surface));

  const violationTotal = results.reduce((sum, result) => sum + result.violations.length, 0);
  const loadErrors = results.filter((result) => result.error);

  const summary = {
    ok: violationTotal === 0 && loadErrors.length === 0,
    locales: ['en', 'pt'],
    surfaces: results.map((result) => ({
      name: result.surface,
      violationCount: result.violations.length,
      error: result.error,
      violations: result.violations,
    })),
    violationTotal,
  };

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:placeholder-check — en/pt placeholder parity');
    for (const result of results) {
      console.log(`  ${result.surface}: ${result.error ? `ERROR (${result.error})` : `${result.violations.length} violation(s)`}`);
      for (const violation of result.violations.slice(0, 50)) {
        console.log(`    - ${violation.key}`);
        console.log(`        en: ${excerptOf(violation.source)}`);
        console.log(`        pt: ${excerptOf(violation.translated)}`);
        if (violation.missing.length) console.log(`        missing: ${violation.missing.join(', ')}`);
        if (violation.added.length) console.log(`        added:   ${violation.added.join(', ')}`);
      }
      if (result.violations.length > 50) {
        console.log(`    - and ${result.violations.length - 50} more`);
      }
    }
    console.log(summary.ok ? '\nResult: OK' : '\nResult: FAIL');
  }

  process.exit(summary.ok ? 0 : 1);
}

function excerptOf(text) {
  const value = String(text);
  return value.length > 120 ? `${value.slice(0, 117)}...` : value;
}

main();
