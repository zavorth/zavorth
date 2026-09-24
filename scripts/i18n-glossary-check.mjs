#!/usr/bin/env node
/**
 * Glossary gate for every locale shipped on each surface.
 *
 * Every neverTranslate glossary term (src/services/localization/glossary.ts)
 * that appears in an English source entry must survive verbatim in EVERY
 * locale file of the surface - machine translation drift anywhere is caught
 * before it ships, not just in the curated pair.
 *
 * Surfaces:
 * - canonical catalogs: src/services/localization/catalogs (en.ts as source)
 * - legacy namespace catalogs: src/services/localization/catalogs/legacy
 * - gateway surface: src/services/localization/catalogs/gateway/messages
 *
 * The script also prints candidate terms (frequent ALL-CAPS tokens in the
 * English source that are not in the glossary yet) as informational
 * suggestions for glossary curation — suggestions never fail the gate.
 *
 * Usage:
 *   node scripts/i18n-glossary-check.mjs
 *   node scripts/i18n-glossary-check.mjs --json
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const GLOSSARY_MODULE_PATH = path.join(ROOT, 'src', 'services', 'localization', 'glossary.ts');
const LOADER_DIR = path.join(ROOT, '.tmp', 'i18n-glossary-check');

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

const CANDIDATE_STOPWORDS = new Set([
  'OK', 'NO', 'YES', 'ALL', 'NOT', 'AND', 'FOR', 'YOU', 'YOUR', 'THE', 'THIS',
  'THAT', 'CAN', 'WILL', 'SET', 'GET', 'USE', 'WITH', 'NEW', 'OFF', 'ON',
]);

const wantJson = process.argv.includes('--json');

/**
 * Generate the tsx-run checker: loads the English source and the glossary
 * once, enumerates every locale file in the surface directory, validates
 * each against the source, and extracts candidate terms from the source.
 */
function ensureChecker() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const checkerPath = path.join(LOADER_DIR, 'surface-checker.mjs');
  const checker = [
    "import { readFileSync, readdirSync } from 'node:fs';",
    "import { join } from 'node:path';",
    "import { pathToFileURL } from 'node:url';",
    "const { collectGlossaryViolations, GLOSSARY } = await import(",
    "  pathToFileURL(process.env.I18N_GLOSSARY_MODULE_PATH).href,",
    ");",
    "const load = async (filePath) => {",
    "  if (filePath.endsWith('.json')) return JSON.parse(readFileSync(filePath, 'utf8'));",
    "  const mod = await import(pathToFileURL(filePath).href);",
    "  return Object.values(mod).find((v) => v && typeof v === 'object');",
    "};",
    "const source = (await load(process.env.I18N_GLOSSARY_SOURCE_PATH)) ?? {};",
    "const dir = process.env.I18N_GLOSSARY_LOCALES_DIR;",
    "const extension = process.env.I18N_GLOSSARY_EXTENSION;",
    "const exclude = new Set((process.env.I18N_GLOSSARY_EXCLUDE || '').split(',').filter(Boolean));",
    "const pattern = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i;",
    "const localeFiles = readdirSync(dir)",
    "  .filter((name) => name.endsWith(extension))",
    "  .map((name) => name.slice(0, -extension.length))",
    "  .filter((base) => pattern.test(base) && base !== 'en' && !exclude.has(base))",
    "  .sort();",
    "const perLocale = [];",
    "let violationTotal = 0;",
    "for (const base of localeFiles) {",
    "  const violations = collectGlossaryViolations(",
    "    source,",
    "    await load(join(dir, base + extension)),",
    "  );",
    "  violationTotal += violations.length;",
    "  perLocale.push({ locale: base, violationCount: violations.length, violations });",
    "}",
    "const collectStrings = (node, out = []) => {",
    "  if (typeof node === 'string') out.push(node);",
    "  else if (node && typeof node === 'object' && !Array.isArray(node)) {",
    "    for (const value of Object.values(node)) collectStrings(value, out);",
    "  }",
    "  return out;",
    "};",
    "const glossaryTerms = new Set(GLOSSARY.map((entry) => entry.term));",
    "const candidates = {};",
    "for (const text of collectStrings(source)) {",
    "  for (const match of text.match(/\\b[A-Z][A-Z0-9]{1,7}\\b/g) ?? []) {",
    "    if (glossaryTerms.has(match)) continue;",
    "    candidates[match] = (candidates[match] ?? 0) + 1;",
    "  }",
    "}",
    "console.log(JSON.stringify({ perLocale, violationTotal, localeCount: localeFiles.length, candidates }));",
    '',
  ].join('\n');
  fs.writeFileSync(checkerPath, checker);
  return checkerPath;
}

function checkSurface(checkerPath, surface) {
  if (!fs.existsSync(surface.source) || !fs.existsSync(surface.localesDir)) {
    return { surface: surface.name, error: 'source or locales dir missing', perLocale: [], violationTotal: 0, localeCount: 0, candidates: {} };
  }
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), checkerPath],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        I18N_GLOSSARY_MODULE_PATH: GLOSSARY_MODULE_PATH,
        I18N_GLOSSARY_SOURCE_PATH: surface.source,
        I18N_GLOSSARY_LOCALES_DIR: surface.localesDir,
        I18N_GLOSSARY_EXTENSION: surface.extension,
        I18N_GLOSSARY_EXCLUDE: [...surface.exclude].join(','),
      },
    },
  );
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || `exit ${result.status}`).slice(0, 400);
    return { surface: surface.name, error: detail, perLocale: [], violationTotal: 0, localeCount: 0, candidates: {} };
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
      candidates: {},
    };
  }
}

function aggregateCandidates(results) {
  const totals = new Map();
  for (const result of results) {
    for (const [term, count] of Object.entries(result.candidates ?? {})) {
      totals.set(term, (totals.get(term) ?? 0) + count);
    }
  }
  return [...totals.entries()]
    .filter(([term, count]) => count >= 3 && !CANDIDATE_STOPWORDS.has(term))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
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
  const candidates = aggregateCandidates(results);
  const ok = violationTotal === 0 && loadErrors.length === 0;

  const summary = {
    ok,
    surfaces: results.map((result) => ({
      name: result.surface,
      localeCount: result.localeCount,
      violationTotal: result.violationTotal,
      error: result.error,
      perLocale: result.perLocale,
    })),
    violationTotal,
    localeTotal,
    candidateTerms: candidates.map(([term, count]) => ({ term, count })),
  };

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:glossary-check — sacred-term preservation, every locale per surface');
    for (const result of results) {
      console.log(
        `  ${result.surface}: ${result.error ? `ERROR (${result.error})` : `${result.localeCount} locales checked, ${result.violationTotal} violation(s)`}`,
      );
      for (const entry of result.perLocale) {
        if (entry.violationCount === 0) continue;
        console.log(`    [${entry.locale}] ${entry.violationCount}:`);
        for (const violation of entry.violations.slice(0, 50)) {
          console.log(`      - ${violation.key} | missing: ${violation.missingTerms.join(', ')}`);
          console.log(`          en: ${excerptOf(violation.source)}`);
          console.log(`          ${entry.locale}: ${excerptOf(violation.translated)}`);
        }
        if (entry.violationCount > 50) {
          console.log(`      - and ${entry.violationCount - 50} more`);
        }
      }
    }
    if (candidates.length > 0) {
      console.log('\n  candidate terms for glossary review (informational, never fails):');
      for (const [term, count] of candidates) {
        console.log(`    - ${term} (${count} occurrences in en sources)`);
      }
    }
    console.log(ok ? '\nResult: OK' : '\nResult: FAIL');
  }

  process.exit(ok ? 0 : 1);
}

main();
