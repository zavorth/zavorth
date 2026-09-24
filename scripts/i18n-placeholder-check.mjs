#!/usr/bin/env node
/**
 * Placeholder-parity gate for every locale shipped on each surface.
 *
 * Each surface's English file is the source of truth; EVERY other locale file
 * in the same directory must carry the exact same placeholder tokens
 * ({count}, {{baseUrl}}, <endpoint>, %s...) in the same amounts. The gate
 * covers all locales - not just the curated pair - so machine-translated
 * drift anywhere is caught before it ships.
 *
 * Surfaces:
 * - canonical catalogs: src/services/localization/catalogs (en.ts as source)
 * - legacy namespace catalogs: src/services/localization/catalogs/legacy
 * - gateway surface: src/services/localization/catalogs/gateway/messages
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
    localesDir: path.join(ROOT, 'src', 'services', 'localization', 'catalogs'),
    extension: '.ts',
    exclude: new Set(['index', 'providerInterviewCatalogs']),
  },
  {
    name: 'legacy namespaces',
    source: path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'legacy', 'en.ts'),
    localesDir: path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'legacy'),
    extension: '.ts',
    exclude: new Set(['index']),
  },
  {
    name: 'gateway surface',
    source: path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'gateway', 'messages', 'en.json'),
    localesDir: path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'gateway', 'messages'),
    extension: '.json',
    exclude: new Set([]),
  },
];

const wantJson = process.argv.includes('--json');

/**
 * Generate the tsx-run checker: loads the English source once, enumerates
 * every locale file in the surface directory, and validates each against
 * the source in-process.
 */
function ensureChecker() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const checkerPath = path.join(LOADER_DIR, 'surface-checker.mjs');
  const checker = [
    "import { readFileSync, readdirSync } from 'node:fs';",
    "import { join } from 'node:path';",
    "import { pathToFileURL } from 'node:url';",
    "const { collectPlaceholderViolations } = await import(",
    "  pathToFileURL(process.env.I18N_PHC_VALIDATOR_PATH).href,",
    ");",
    "const load = async (filePath) => {",
    "  if (filePath.endsWith('.json')) return JSON.parse(readFileSync(filePath, 'utf8'));",
    "  const mod = await import(pathToFileURL(filePath).href);",
    "  return Object.values(mod).find((v) => v && typeof v === 'object');",
    "};",
    "const source = (await load(process.env.I18N_PHC_SOURCE_PATH)) ?? {};",
    "const dir = process.env.I18N_PHC_LOCALES_DIR;",
    "const extension = process.env.I18N_PHC_EXTENSION;",
    "const exclude = new Set((process.env.I18N_PHC_EXCLUDE || '').split(',').filter(Boolean));",
    "const pattern = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i;",
    "const localeFiles = readdirSync(dir)",
    "  .filter((name) => name.endsWith(extension))",
    "  .map((name) => name.slice(0, -extension.length))",
    "  .filter((base) => pattern.test(base) && base !== 'en' && !exclude.has(base))",
    "  .sort();",
    "const perLocale = [];",
    "let violationTotal = 0;",
    "for (const base of localeFiles) {",
    "  const violations = collectPlaceholderViolations(",
    "    source,",
    "    await load(join(dir, base + extension)),",
    "  );",
    "  violationTotal += violations.length;",
    "  perLocale.push({ locale: base, violationCount: violations.length, violations });",
    "}",
    "console.log(JSON.stringify({ perLocale, violationTotal, localeCount: localeFiles.length }));",
    '',
  ].join('\n');
  fs.writeFileSync(checkerPath, checker);
  return checkerPath;
}

function checkSurface(checkerPath, surface) {
  if (!fs.existsSync(surface.source) || !fs.existsSync(surface.localesDir)) {
    return { surface: surface.name, error: 'source or locales dir missing', perLocale: [], violationTotal: 0, localeCount: 0 };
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
        I18N_PHC_LOCALES_DIR: surface.localesDir,
        I18N_PHC_EXTENSION: surface.extension,
        I18N_PHC_EXCLUDE: [...surface.exclude].join(','),
      },
    },
  );
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || `exit ${result.status}`).slice(0, 400);
    return { surface: surface.name, error: detail, perLocale: [], violationTotal: 0, localeCount: 0 };
  }
  try {
    const parsed = JSON.parse(result.stdout);
    return { surface: surface.name, error: null, ...parsed };
  } catch (err) {
    return {
      surface: surface.name,
      error: `surface report parse failed: ${err instanceof Error ? err.message : String(err)}`,
      perLocale: [],
      violationTotal: 0,
      localeCount: 0,
    };
  }
}

function excerptOf(text) {
  const value = String(text);
  return value.length > 120 ? `${value.slice(0, 117)}...` : value;
}

function main() {
  const checkerPath = ensureChecker();
  const results = SURFACES.map((surface) => checkSurface(checkerPath, surface));

  const violationTotal = results.reduce((sum, result) => sum + result.violationTotal, 0);
  const localeTotal = results.reduce((sum, result) => sum + result.localeCount, 0);
  const loadErrors = results.filter((result) => result.error);
  const ok = violationTotal === 0 && loadErrors.length === 0;

  const summary = {
    ok,
    locales: ['every locale per surface (source: en)'],
    surfaces: results.map((result) => ({
      name: result.surface,
      localeCount: result.localeCount,
      violationTotal: result.violationTotal,
      error: result.error,
      perLocale: result.perLocale,
    })),
    violationTotal,
    localeTotal,
  };

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:placeholder-check — placeholder parity, every locale per surface');
    for (const result of results) {
      const flagged = result.perLocale.filter((entry) => entry.violationCount > 0);
      console.log(
        `  ${result.surface}: ${result.error ? `ERROR (${result.error})` : `${result.localeCount} locales checked, ${result.violationTotal} violation(s)`}`,
      );
      for (const entry of result.perLocale) {
        if (entry.violationCount === 0) continue;
        console.log(`    [${entry.locale}] ${entry.violationCount}:`);
        for (const violation of entry.violations.slice(0, 50)) {
          console.log(`      - ${violation.key} | missing: ${violation.missing.join(', ')} | added: ${violation.added.join(', ')}`);
          console.log(`          en: ${excerptOf(violation.source)}`);
          console.log(`          ${entry.locale}: ${excerptOf(violation.translated)}`);
        }
        if (entry.violationCount > 50) {
          console.log(`      - and ${entry.violationCount - 50} more`);
        }
      }
      if (flagged.length > 0 && result.error) console.log(`    (error: ${result.error})`);
    }
    console.log(ok ? '\nResult: OK' : '\nResult: FAIL');
  }

  process.exit(ok ? 0 : 1);
}

main();
