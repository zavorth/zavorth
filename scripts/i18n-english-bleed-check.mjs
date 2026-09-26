#!/usr/bin/env node
/**
 * English-bleed gate: detect translatable prose that is still identical to the
 * English source. Structural invariants (placeholders, code, URLs, commands,
 * versions, acronyms, and glossary terms) are not treated as bleed.
 *
 * Usage:
 *   node scripts/i18n-english-bleed-check.mjs
 *   node scripts/i18n-english-bleed-check.mjs --json
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const UNIT_MODULE_PATH = path.join(ROOT, 'src', 'services', 'localization', 'translation-unit.ts');
const LOADER_DIR = path.join(ROOT, '.tmp', 'i18n-english-bleed-check');
const REPORT_PATH = path.join(ROOT, '.tmp', 'i18n-english-bleed-report.json');
const wantJson = process.argv.includes('--json');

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
    exclude: new Set(),
  },
];

function ensureChecker() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const checkerPath = path.join(LOADER_DIR, 'surface-checker.mjs');
  const checker = [
    "import { readFileSync, readdirSync } from 'node:fs';",
    "import { join } from 'node:path';",
    "import { pathToFileURL } from 'node:url';",
    `const { createTranslationUnit, isAmbiguousLabel } = await import(pathToFileURL(${JSON.stringify(UNIT_MODULE_PATH)}).href);`,
    "const load = async (filePath) => {",
    "  if (filePath.endsWith('.json')) return JSON.parse(readFileSync(filePath, 'utf8'));",
    "  const mod = await import(pathToFileURL(filePath).href);",
    "  return Object.values(mod).find((value) => value && typeof value === 'object');",
    "};",
    "const flatten = (value, prefix = '', out = {}) => {",
    "  for (const [key, child] of Object.entries(value ?? {})) {",
    "    const fullKey = prefix ? prefix + '.' + key : key;",
    "    if (typeof child === 'string') out[fullKey] = child;",
    "    else if (child && typeof child === 'object' && !Array.isArray(child)) flatten(child, fullKey, out);",
    "  }",
    "  return out;",
    "};",
    "const source = flatten(await load(process.env.I18N_BLEED_SOURCE_PATH));",
    "const dir = process.env.I18N_BLEED_LOCALES_DIR;",
    "const extension = process.env.I18N_BLEED_EXTENSION;",
    "const exclude = new Set((process.env.I18N_BLEED_EXCLUDE || '').split(',').filter(Boolean));",
    "const localeFiles = readdirSync(dir).filter((name) => name.endsWith(extension)).map((name) => name.slice(0, -extension.length)).filter((locale) => /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(locale) && locale !== 'en' && !exclude.has(locale)).sort();",
    "const perLocale = [];",
    "const localeValues = new Map();",
    "for (const locale of localeFiles) {",
    "  localeValues.set(locale, flatten(await load(join(dir, locale + extension))));",
    "}",
    "const consensus = new Map();",
    "for (const key of Object.keys(source)) {",
    "  const identical = [];",
    "  const translatedCount = [];",
    "  for (const [locale, values] of localeValues) {",
    "    const value = values[key];",
    "    if (value === undefined) continue;",
    "    if (value === source[key]) identical.push(locale);",
    "    else translatedCount.push(locale);",
    "  }",
    "  consensus.set(key, { identical, translatedCount });",
    "}",
    "let unresolvedCount = 0;",
    "let ambiguousCount = 0;",
    "let invariantCount = 0;",
    "for (const locale of localeFiles) {",
    "  const translated = localeValues.get(locale);",
    "  const unresolved = [];",
    "  const ambiguous = [];",
    "  let localeInvariantCount = 0;",
    "  for (const [key, sourceText] of Object.entries(source)) {",
    "    if (translated[key] !== sourceText) continue;",
    "    const unit = createTranslationUnit(sourceText, { key });",
    "    if (unit.kind === 'invariant') { localeInvariantCount += 1; continue; }",
    "    const signal = consensus.get(key);",
    "    const item = { key, kind: unit.kind, source: sourceText, peerTranslated: signal.translatedCount.length, peerTotal: signal.identical.length + signal.translatedCount.length };",
    "    if (isAmbiguousLabel(unit)) ambiguous.push(signal.translatedCount.length ? { ...item, note: 'peers translated' } : item);",
    "    else unresolved.push({ ...item, segments: unit.segments });",
    "  }",
    "  unresolvedCount += unresolved.length;",
    "  ambiguousCount += ambiguous.length;",
    "  invariantCount += localeInvariantCount;",
    "  perLocale.push({ locale, unresolvedCount: unresolved.length, ambiguousCount: ambiguous.length, invariantCount: localeInvariantCount, unresolved, ambiguous });",
    "}",
    "console.log(JSON.stringify({ perLocale, unresolvedCount, ambiguousCount, invariantCount, localeCount: localeFiles.length }));",
  ].join('\n');
  fs.writeFileSync(checkerPath, checker, 'utf8');
  return checkerPath;
}

function checkSurface(checkerPath, surface) {
  if (!fs.existsSync(surface.source) || !fs.existsSync(surface.localesDir)) {
    return { surface: surface.name, error: 'source or locales dir missing', perLocale: [], unresolvedCount: 0, ambiguousCount: 0, invariantCount: 0, localeCount: 0 };
  }
  const result = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), checkerPath], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: {
      ...process.env,
      I18N_BLEED_SOURCE_PATH: surface.source,
      I18N_BLEED_LOCALES_DIR: surface.localesDir,
      I18N_BLEED_EXTENSION: surface.extension,
      I18N_BLEED_EXCLUDE: [...surface.exclude].join(','),
    },
  });
  if (result.status !== 0) {
    return { surface: surface.name, error: (result.stderr || result.stdout || `exit ${result.status}`).slice(0, 500), perLocale: [], unresolvedCount: 0, ambiguousCount: 0, invariantCount: 0, localeCount: 0 };
  }
  try {
    const parsed = JSON.parse(result.stdout);
    return { surface: surface.name, error: null, ...parsed };
  } catch (error) {
    return { surface: surface.name, error: `report parse failed: ${error instanceof Error ? error.message : String(error)}`, perLocale: [], unresolvedCount: 0, invariantCount: 0, localeCount: 0 };
  }
}

function main() {
  const checkerPath = ensureChecker();
  const results = SURFACES.map((surface) => checkSurface(checkerPath, surface));
  const unresolvedCount = results.reduce((sum, result) => sum + result.unresolvedCount, 0);
  const ambiguousCount = results.reduce((sum, result) => sum + (result.ambiguousCount ?? 0), 0);
  const invariantCount = results.reduce((sum, result) => sum + result.invariantCount, 0);
  const errors = results.filter((result) => result.error);
  const report = {
    ok: unresolvedCount === 0 && errors.length === 0,
    unresolvedCount,
    ambiguousCount,
    invariantCount,
    localeCount: results.reduce((sum, result) => sum + result.localeCount, 0),
    surfaces: results,
  };
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
  if (wantJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('i18n:english-bleed-check — translatable prose still identical to English');
    for (const result of results) {
      console.log(`  ${result.surface}: ${result.error ? `ERROR (${result.error})` : `${result.localeCount} locales, ${result.unresolvedCount} unresolved, ${result.ambiguousCount ?? 0} ambiguous, ${result.invariantCount} invariant`}`);
      for (const locale of result.perLocale.filter((entry) => entry.unresolvedCount > 0)) {
        console.log(`    [${locale.locale}] ${locale.unresolvedCount}:`);
        for (const item of locale.unresolved.slice(0, 20)) {
          console.log(`      - ${item.key} (${item.kind}) | ${item.source}`);
        }
        if (locale.unresolvedCount > 20) console.log(`      - and ${locale.unresolvedCount - 20} more`);
      }
    }
    console.log(`\nReport: ${REPORT_PATH}`);
    console.log(report.ok ? 'Result: OK' : 'Result: FAIL');
  }
  process.exit(report.ok ? 0 : 1);
}

main();
