#!/usr/bin/env node
/**
 * ICU MessageFormat integrity gate for every locale shipped on each surface.
 *
 * Plural/select strings carry a structural skeleton: the argument name, the
 * `plural`/`select`/`selectordinal` type, and the `zero|one|two|few|many|other`
 * branch labels. Only the human-readable branch bodies may be translated.
 *
 * Machine translation routinely rewrites those keywords into the target
 * language (`{count, plural, one {...} other {...}}` becomes
 * `{عدد, جمع, واحد {...} آخر {...}}`), which stops parsing as ICU and throws at
 * render time. Placeholder parity does not catch this because the braces still
 * balance, so this gate owns skeleton preservation.
 *
 * Surfaces:
 * - canonical catalogs: src/services/localization/catalogs (en.ts as source)
 * - legacy namespace catalogs: src/services/localization/catalogs/legacy
 * - gateway surface: src/services/localization/catalogs/gateway/messages
 *
 * Usage:
 *   node scripts/i18n-icu-check.mjs
 *   node scripts/i18n-icu-check.mjs --json
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const VALIDATOR_PATH = path.join(ROOT, 'src', 'services', 'localization', 'placeholder-validator.ts');
const LOADER_DIR = path.join(ROOT, '.tmp', 'i18n-icu-check');
const REPORT_PATH = path.join(ROOT, '.tmp', 'i18n-icu-report.json');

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

function ensureChecker() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const checkerPath = path.join(LOADER_DIR, 'surface-checker.mjs');
  const checker = [
    "import { readFileSync, readdirSync } from 'node:fs';",
    "import { join } from 'node:path';",
    "import { pathToFileURL } from 'node:url';",
    "const { collectIcuViolations } = await import(",
    "  pathToFileURL(process.env.I18N_ICU_VALIDATOR_PATH).href,",
    ");",
    "const load = async (filePath) => {",
    "  if (filePath.endsWith('.json')) return JSON.parse(readFileSync(filePath, 'utf8'));",
    "  const mod = await import(pathToFileURL(filePath).href);",
    "  return Object.values(mod).find((v) => v && typeof v === 'object');",
    "};",
    "const source = (await load(process.env.I18N_ICU_SOURCE_PATH)) ?? {};",
    "const dir = process.env.I18N_ICU_LOCALES_DIR;",
    "const extension = process.env.I18N_ICU_EXTENSION;",
    "const exclude = new Set((process.env.I18N_ICU_EXCLUDE || '').split(',').filter(Boolean));",
    "const pattern = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i;",
    "const localeFiles = readdirSync(dir)",
    "  .filter((name) => name.endsWith(extension))",
    "  .map((name) => name.slice(0, -extension.length))",
    "  .filter((base) => pattern.test(base) && base !== 'en' && !exclude.has(base))",
    "  .sort();",
    "const perLocale = [];",
    "let violationTotal = 0;",
    "for (const base of localeFiles) {",
    "  const violations = collectIcuViolations(",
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
    return {
      surface: surface.name,
      error: 'source or locales dir missing',
      perLocale: [],
      violationTotal: 0,
      localeCount: 0,
    };
  }
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), checkerPath],
    {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      env: {
        ...process.env,
        I18N_ICU_VALIDATOR_PATH: VALIDATOR_PATH,
        I18N_ICU_SOURCE_PATH: surface.source,
        I18N_ICU_LOCALES_DIR: surface.localesDir,
        I18N_ICU_EXTENSION: surface.extension,
        I18N_ICU_EXCLUDE: [...surface.exclude].join(','),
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
    violationTotal,
    localeTotal,
    surfaces: results.map((result) => ({
      name: result.surface,
      localeCount: result.localeCount,
      violationTotal: result.violationTotal,
      error: result.error,
      perLocale: result.perLocale,
    })),
  };

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:icu-check — ICU MessageFormat skeleton integrity, every locale per surface');
    for (const result of results) {
      console.log(
        `  ${result.surface}: ${result.error ? `ERROR (${result.error})` : `${result.localeCount} locales checked, ${result.violationTotal} violation(s)`}`,
      );
      for (const entry of result.perLocale) {
        if (entry.violationCount === 0) continue;
        console.log(`    [${entry.locale}] ${entry.violationCount}:`);
        for (const violation of entry.violations.slice(0, 50)) {
          console.log(`      - ${violation.key} (${violation.reason})`);
          console.log(`          en: ${excerptOf(violation.source)}`);
          console.log(`          ${entry.locale}: ${excerptOf(violation.translated)}`);
        }
        if (entry.violationCount > 50) {
          console.log(`      - and ${entry.violationCount - 50} more`);
        }
      }
    }
    console.log(`\nReport: ${REPORT_PATH}`);
    console.log(ok ? 'Result: OK' : 'Result: FAIL');
  }

  process.exit(ok ? 0 : 1);
}

main();
