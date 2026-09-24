#!/usr/bin/env node
/**
 * Glossary gate for the curated locale pair (en/pt).
 *
 * Every neverTranslate glossary term (src/services/localization/glossary.ts)
 * that appears in an English source entry must survive verbatim in the
 * Portuguese translation — sacred terms are never machine-translated
 * (i18n plan rule §6.2.7).
 *
 * Surfaces (mirrors i18n:check scope):
 * - canonical catalogs: src/services/localization/catalogs/{en,pt}.ts
 * - legacy namespace catalogs: src/services/localization/catalogs/legacy/{en,pt}.ts
 * - materialized gateway surface: src/ai-gateway/i18n/messages/{en,pt}.json
 *
 * The script also prints candidate terms (frequent ALL-CAPS tokens in the
 * English sources that are not in the glossary yet) as informational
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

const CANDIDATE_STOPWORDS = new Set([
  'OK', 'NO', 'YES', 'ALL', 'NOT', 'AND', 'FOR', 'YOU', 'YOUR', 'THE', 'THIS',
  'THAT', 'CAN', 'WILL', 'SET', 'GET', 'USE', 'WITH', 'NEW', 'OFF', 'ON',
]);

const wantJson = process.argv.includes('--json');

/**
 * Generate the tsx-run checker that loads one surface pair plus the
 * TypeScript glossary module and prints violations and candidate terms as
 * JSON. Regenerated on every run; .tmp is disposable workspace.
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
    "const { collectGlossaryViolations, GLOSSARY } = await import(",
    "  pathToFileURL(process.env.I18N_GLOSSARY_MODULE_PATH).href,",
    ");",
    "const source = (await load(process.env.I18N_GLOSSARY_SOURCE_PATH)) ?? {};",
    "const target = await load(process.env.I18N_GLOSSARY_TARGET_PATH);",
    "const violations = collectGlossaryViolations(source, target);",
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
    "console.log(JSON.stringify({ violations, candidates }));",
    '',
  ].join('\n');
  fs.writeFileSync(checkerPath, checker);
  return checkerPath;
}

function checkSurface(checkerPath, surface) {
  if (!fs.existsSync(surface.source) || !fs.existsSync(surface.target)) {
    return { surface: surface.name, error: 'source or target file missing', violations: [], candidates: {} };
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
        I18N_GLOSSARY_TARGET_PATH: surface.target,
      },
    },
  );
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || `exit ${result.status}`).slice(0, 400);
    return { surface: surface.name, error: detail, violations: [], candidates: {} };
  }
  try {
    const parsed = JSON.parse(result.stdout);
    return {
      surface: surface.name,
      error: null,
      violations: parsed.violations,
      candidates: parsed.candidates ?? {},
    };
  } catch (err) {
    return {
      surface: surface.name,
      error: `pair report parse failed: ${err instanceof Error ? err.message : String(err)}`,
      violations: [],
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

  const violationTotal = results.reduce((sum, result) => sum + result.violations.length, 0);
  const loadErrors = results.filter((result) => result.error);
  const candidates = aggregateCandidates(results);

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
    candidateTerms: candidates.map(([term, count]) => ({ term, count })),
  };

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:glossary-check — en/pt sacred-term preservation');
    for (const result of results) {
      console.log(`  ${result.surface}: ${result.error ? `ERROR (${result.error})` : `${result.violations.length} violation(s)`}`);
      for (const violation of result.violations.slice(0, 50)) {
        console.log(`    - ${violation.key} | missing: ${violation.missingTerms.join(', ')}`);
        console.log(`        en: ${excerptOf(violation.source)}`);
        console.log(`        pt: ${excerptOf(violation.translated)}`);
      }
      if (result.violations.length > 50) {
        console.log(`    - and ${result.violations.length - 50} more`);
      }
    }
    if (candidates.length > 0) {
      console.log('\n  candidate terms for glossary review (informational, never fails):');
      for (const [term, count] of candidates) {
        console.log(`    - ${term} (${count} occurrences in en sources)`);
      }
    }
    console.log(summary.ok ? '\nResult: OK' : '\nResult: FAIL');
  }

  process.exit(summary.ok ? 0 : 1);
}

main();
