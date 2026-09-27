#!/usr/bin/env node
/**
 * i18n coverage-diff gate: keeps declared locales real and catalog drift dead.
 *
 * Two ratchets, both compared against scripts/i18n-coverage-allowlist.json:
 *   1. Structural — every SUPPORTED_LOCALES entry must ship a builtin catalog
 *      file. Locales are allowed to appear in the allowlist `missingLocales`
 *      budget only while their catalog is being generated; the budget may
 *      never grow and every generated catalog must remove its entry.
 *   2. Drift — for every builtin catalog, the number of English string leaves
 *      missing from it may never exceed its `keyBudgets` allowance. Adding
 *      English keys without translating them fails the build until the
 *      budget is consciously raised (or the translations land).
 *
 * Usage:
 *   node scripts/i18n-coverage-diff.mjs            (enforce)
 *   node scripts/i18n-coverage-diff.mjs --json     (machine-readable report)
 *   node scripts/i18n-coverage-diff.mjs --update-baseline (regenerate allowlist)
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const CONTRACTS_PATH = path.join(ROOT, 'src', 'services', 'localization', 'localeContracts.ts');
const CATALOGS_DIR = path.join(ROOT, 'src', 'services', 'localization', 'catalogs');
const LOADER_DIR = path.join(ROOT, '.tmp', 'i18n-coverage-check');
const ALLOWLIST_PATH = path.join(ROOT, 'scripts', 'i18n-coverage-allowlist.json');

const wantJson = process.argv.includes('--json');
const updateBaseline = process.argv.includes('--update-baseline');

function ensureLoader() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const loaderPath = path.join(LOADER_DIR, 'coverage-loader.mjs');
  const loader = [
    "import { readdirSync } from 'node:fs';",
    "import { join } from 'node:path';",
    "import { pathToFileURL } from 'node:url';",
    `const contracts = await import(pathToFileURL(process.env.I18N_COVERAGE_CONTRACTS).href);`,
    `const dir = process.env.I18N_COVERAGE_CATALOGS_DIR;`,
    "const pattern = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i;",
    "const localeFiles = readdirSync(dir)",
    "  .filter((name) => name.endsWith('.ts'))",
    "  .map((name) => name.slice(0, -3))",
    "  .filter((base) => pattern.test(base));",
    "const collectLeaves = (node, prefix, out) => {",
    "  for (const [key, value] of Object.entries(node ?? {})) {",
    "    const leafPath = prefix ? `${prefix}.${key}` : key;",
    "    if (typeof value === 'string') { out[leafPath] = value; continue; }",
    "    if (value && typeof value === 'object' && !Array.isArray(value)) {",
    "      collectLeaves(value, leafPath, out);",
    "    }",
    "  }",
    "  return out;",
    "};",
    "const catalogs = {};",
    "for (const base of localeFiles) {",
    "  const mod = await import(pathToFileURL(join(dir, `${base}.ts`)).href);",
    "  const catalog = Object.values(mod).find((v) => v && typeof v === 'object');",
    "  catalogs[base] = catalog ?? null;",
    "}",
    "const enLeaves = collectLeaves(catalogs.en ?? {}, '', {});",
    "const report = { supportedLocales: [...contracts.SUPPORTED_LOCALES], catalogs: {} };",
    "for (const [base, catalog] of Object.entries(catalogs)) {",
    "  if (base === 'en') continue;",
    "  const leaves = collectLeaves(catalog ?? {}, '', {});",
    "  const missing = Object.keys(enLeaves).filter((leafPath) => !(leafPath in leaves));",
    "  report.catalogs[base] = { missingKeys: missing.length, missingSample: missing.slice(0, 5) };",
    "}",
    "console.log(JSON.stringify(report));",
  ].join('\n');
  fs.writeFileSync(loaderPath, loader, 'utf8');
  return loaderPath;
}

function runLoader() {
  const loaderPath = ensureLoader();
  const result = spawnSync(process.execPath, ['--import', 'tsx', loaderPath], {
    env: {
      ...process.env,
      I18N_COVERAGE_CONTRACTS: CONTRACTS_PATH,
      I18N_COVERAGE_CATALOGS_DIR: CATALOGS_DIR,
    },
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`coverage loader failed: ${result.stderr}`);
  }
  return JSON.parse(result.stdout);
}

function readAllowlist() {
  if (!fs.existsSync(ALLOWLIST_PATH)) {
    return { schemaVersion: 1, description: '', missingLocales: [], keyBudgets: {} };
  }
  return JSON.parse(fs.readFileSync(ALLOWLIST_PATH, 'utf8'));
}

function writeAllowlist(allowlist) {
  fs.writeFileSync(ALLOWLIST_PATH, `${JSON.stringify(allowlist, null, 2)}\n`, 'utf8');
}

const report = runLoader();
const allowlist = readAllowlist();

const missingLocales = report.supportedLocales.filter(
  (locale) => locale !== 'en' && !(locale in report.catalogs),
);
const allowedMissing = new Set(allowlist.missingLocales ?? []);
const structuralViolations = missingLocales.filter((locale) => !allowedMissing.has(locale));
const structuralReclaimed = [...allowedMissing].filter((locale) => !missingLocales.includes(locale));

const driftViolations = [];
for (const [locale, entry] of Object.entries(report.catalogs)) {
  const budget = allowlist.keyBudgets?.[locale] ?? 0;
  if (entry.missingKeys > budget) {
    driftViolations.push({ locale, missingKeys: entry.missingKeys, budget });
  }
}

if (updateBaseline) {
  writeAllowlist({
    schemaVersion: 1,
    description:
      'Coverage budgets for the i18n coverage-diff gate. missingLocales may only shrink (remove entries as builtin catalogs land); keyBudgets freeze the tolerated English-leaf drift per builtin catalog and may only shrink unless consciously raised.',
    missingLocales,
    keyBudgets: Object.fromEntries(
      Object.entries(report.catalogs).map(([locale, entry]) => [locale, entry.missingKeys]),
    ),
  });
}

if (wantJson) {
  console.log(JSON.stringify({ report, structuralViolations, structuralReclaimed, driftViolations }, null, 2));
}

if (structuralViolations.length > 0) {
  console.error(`[i18n-coverage-diff] FAIL: supported locale(s) without builtin catalog: ${structuralViolations.join(', ')}`);
  console.error('  Generate the catalog with the on-demand engine and commit it, or declare the locale consciously in the allowlist.');
  process.exit(1);
}

for (const { locale, missingKeys, budget } of driftViolations) {
  console.error(`[i18n-coverage-diff] FAIL: ${locale} drift grew to ${missingKeys} missing English leaves (budget ${budget}).`);
  console.error('  Translate the new keys or consciously raise the budget in scripts/i18n-coverage-allowlist.json.');
}
if (driftViolations.length > 0) {
  process.exit(1);
}

if (structuralReclaimed.length > 0) {
  console.error(`[i18n-coverage-diff] NOTE: builtin catalog(s) landed for ${structuralReclaimed.join(', ')} — remove them from the allowlist budget.`);
}

if (updateBaseline) {
  console.log('Result: baseline updated');
} else {
  console.log(
    `Result: OK (${missingLocales.length} locale(s) in missing-locale budget, ` +
    `${Object.keys(report.catalogs).length} builtin catalog(s) within drift budgets)`,
  );
}
