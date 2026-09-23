#!/usr/bin/env node
/**
 * Translation-memory gate (checklist §8 row 8).
 *
 * The translation memory itself is machine-local and unversioned
 * (~/.zavorth/tm/), so this gate verifies the MECHANISM hermetically instead of
 * repo state: a self-test runs the real TranslationMemory module against a
 * throwaway directory with an injected clock and asserts exact/normalized/
 * fuzzy lookups, usage stats, expiration pruning, glossary invalidation, and
 * persistence. It also prints an informational report of the local memory.
 *
 * Maintenance is explicit by design (plan rule §6.2.8 — the memory is
 * precious, entries are never discarded lightly):
 *   node scripts/i18n-tm-check.mjs --prune-days=180   # expire entries unused for N days
 *   node scripts/i18n-tm-check.mjs --revalidate-glossary  # drop entries stale against glossary.ts
 *
 * Usage:
 *   node scripts/i18n-tm-check.mjs [--json] [--prune-days=N] [--revalidate-glossary]
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const TM_MODULE_PATH = path.join(ROOT, 'src', 'services', 'localization', 'translation-memory.ts');
const PLACEHOLDER_MODULE_PATH = path.join(ROOT, 'src', 'services', 'localization', 'placeholder-validator.ts');
const LOADER_DIR = path.join(ROOT, '.tmp', 'i18n-tm-check');
const LOCAL_TM_DIR = path.join(os.homedir(), '.zavorth', 'tm');

const wantJson = process.argv.includes('--json');
const pruneDaysMatch = process.argv.find((arg) => arg.startsWith('--prune-days='));
const pruneDays = pruneDaysMatch ? Number.parseInt(pruneDaysMatch.slice('--prune-days='.length), 10) : null;
const revalidateGlossary = process.argv.includes('--revalidate-glossary');
const maintenanceRequested = pruneDays !== null || revalidateGlossary;

if (pruneDays !== null && (!Number.isFinite(pruneDays) || pruneDays <= 0)) {
  console.error('i18n:tm-check: --prune-days must be a positive integer');
  process.exit(1);
}

/**
 * Generate the tsx-run checker that imports the real TypeScript modules.
 * Modes (I18N_TM_MODE env): "selftest" runs the hermetic functional suite;
 * "maintenance" applies explicit expiry/glossary invalidation to the real
 * local memory.
 */
function ensureChecker() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const checkerPath = path.join(LOADER_DIR, 'tm-checker.mjs');
  const checker = [
    "import { mkdtempSync, rmSync } from 'node:fs';",
    "import { tmpdir } from 'node:os';",
    "import { join } from 'node:path';",
    "import { pathToFileURL } from 'node:url';",
    "const { TranslationMemory } = await import(pathToFileURL(process.env.I18N_TM_MODULE_PATH).href);",
    "const { diffPlaceholders } = await import(pathToFileURL(process.env.I18N_TM_PLACEHOLDER_MODULE_PATH).href);",
    "const DAY = 24 * 60 * 60 * 1000;",
    "if (process.env.I18N_TM_MODE === 'maintenance') {",
    "  const tm = new TranslationMemory();",
    "  let pruned = 0;",
    "  let revalidated = 0;",
    "  if (process.env.I18N_TM_PRUNE_DAYS) {",
    "    pruned = tm.pruneOldEntries(Number(process.env.I18N_TM_PRUNE_DAYS) * DAY);",
    "  }",
    "  if (process.env.I18N_TM_REVALIDATE_GLOSSARY === '1') {",
    "    revalidated = tm.revalidateAgainstGlossary();",
    "  }",
    "  console.log(JSON.stringify({ mode: 'maintenance', pruned, revalidated, report: tm.getStorageReport() }));",
    "} else {",
    "  const failures = [];",
    "  const dir = mkdtempSync(join(tmpdir(), 'zavorth-tm-selftest-'));",
    "  try {",
    "    const clock = { value: 1_000_000 };",
    "    const tm = new TranslationMemory({ storageDir: dir, now: () => clock.value });",
    "    tm.store('es', 'Load {count} items', 'Cargar {count} elementos');",
    "    tm.store('es', 'Zavorth is locked', 'O Zavorth está trancado');",
    "    tm.store('es', 'Completely unrelated phrase about apples', 'Frase totalmente sem relação com maçãs');",
    "    const exact = tm.lookup('es', 'Load {count} items');",
    "    if (!exact || exact.matchType !== 'exact' || exact.translated !== 'Cargar {count} elementos') {",
    "      failures.push('exact lookup failed: ' + JSON.stringify(exact));",
    "    }",
    "    const normalized = tm.lookup('es', 'load {count}   items.');",
    "    if (!normalized || normalized.matchType !== 'normalized' || normalized.translated !== 'Cargar {count} elementos') {",
    "      failures.push('normalized lookup failed: ' + JSON.stringify(normalized));",
    "    }",
    "    const fuzzy = tm.lookup('es', 'Zavorth is lockedd');",
    "    if (!fuzzy || fuzzy.matchType !== 'fuzzy' || fuzzy.similarity < 0.92) {",
    "      failures.push('fuzzy lookup failed: ' + JSON.stringify(fuzzy));",
    "    }",
    "    if (tm.lookup('es', 'Something entirely new') !== null) {",
    "      failures.push('unrelated source must miss');",
    "    }",
    "    const repeat = tm.lookup('es', 'Load {count} items');",
    "    if (!repeat || repeat.useCount !== 3) {",
    "      failures.push('use count must track repeated hits (normalized lookup hits the same entry)');",
    "    }",
    "    if (!repeat || !diffPlaceholders('Load {count} items', repeat.translated).ok) {",
    "      failures.push('placeholder validation on translation-memory hit failed');",
    "    }",
    "    const stats = tm.getRuntimeStats();",
    "    const expected = { stored: 3, lookups: 5, exactHits: 2, normalizedHits: 1, fuzzyHits: 1, misses: 1, aiCallsAvoided: 4 };",
    "    for (const [key, value] of Object.entries(expected)) {",
    "      if (stats[key] !== value) failures.push('stat ' + key + ': expected ' + value + ', got ' + stats[key]);",
    "    }",
    "    clock.value += 10 * DAY;",
    "    tm.store('es', 'Fresh entry', 'Entrada nova');",
    "    const pruned = tm.pruneOldEntries(1 * DAY);",
    "    if (pruned !== 3 || tm.entryCount('es') !== 1) {",
    "      failures.push('prune expected 3 removed and 1 kept, got ' + pruned + ' / ' + tm.entryCount('es'));",
    "    }",
    "    tm.store('fr', 'Zavorth is locked', 'Está verrouillé');",
    "    tm.store('fr', 'Hello there', 'Bonjour');",
    "    const revalidatedCount = tm.revalidateAgainstGlossary();",
    "    if (revalidatedCount !== 1 || tm.entryCount('fr') !== 1) {",
    "      failures.push('glossary revalidation expected 1 removed, got ' + revalidatedCount);",
    "    }",
    "    const reloaded = new TranslationMemory({ storageDir: dir });",
    "    if (reloaded.entryCount('fr') !== 1 || reloaded.hasEntries('de')) {",
    "      failures.push('persistence reload failed');",
    "    }",
    "    const report = reloaded.getStorageReport();",
    "    if (report.fr?.entries !== 1 || report.es?.entries !== 1) {",
    "      failures.push('storage report failed: ' + JSON.stringify(report));",
    "    }",
    "  } finally {",
    "    rmSync(dir, { recursive: true, force: true });",
    "  }",
    "  console.log(JSON.stringify({ mode: 'selftest', failures }));",
    "}",
    '',
  ].join('\n');
  fs.writeFileSync(checkerPath, checker);
  return checkerPath;
}

function runChecker(checkerPath, mode, extraEnv = {}) {
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), checkerPath],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        I18N_TM_MODULE_PATH: TM_MODULE_PATH,
        I18N_TM_PLACEHOLDER_MODULE_PATH: PLACEHOLDER_MODULE_PATH,
        I18N_TM_MODE: mode,
        ...extraEnv,
      },
    },
  );
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || `exit ${result.status}`).slice(0, 600);
    return { ok: false, error: detail };
  }
  try {
    return { ok: true, report: JSON.parse(result.stdout) };
  } catch (err) {
    return { ok: false, error: `checker report parse failed: ${err instanceof Error ? err.message : String(err)}` };
  }
}

function readLocalReport() {
  const report = {};
  try {
    if (!fs.existsSync(LOCAL_TM_DIR)) return report;
    for (const name of fs.readdirSync(LOCAL_TM_DIR)) {
      if (!name.endsWith('.json')) continue;
      const locale = name.slice(0, -'.json'.length);
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(LOCAL_TM_DIR, name), 'utf8'));
        const entries = Array.isArray(parsed?.entries) ? parsed.entries : [];
        report[locale] = {
          entries: entries.length,
          totalUses: entries.reduce((sum, entry) => sum + (typeof entry?.useCount === 'number' ? entry.useCount : 0), 0),
        };
      } catch {
        report[locale] = { entries: -1, totalUses: 0 };
      }
    }
  } catch {
    // informational only
  }
  return report;
}

function main() {
  const failures = [];
  const checkerPath = ensureChecker();

  const selftest = runChecker(checkerPath, 'selftest');
  if (!selftest.ok) {
    failures.push(`selftest could not run: ${selftest.error}`);
  } else {
    failures.push(...(selftest.report.failures ?? []));
  }

  let maintenance = null;
  if (maintenanceRequested) {
    maintenance = runChecker(checkerPath, 'maintenance', {
      I18N_TM_PRUNE_DAYS: pruneDays !== null ? String(pruneDays) : '',
      I18N_TM_REVALIDATE_GLOSSARY: revalidateGlossary ? '1' : '',
    });
    if (!maintenance.ok) {
      failures.push(`maintenance could not run: ${maintenance.error}`);
    }
  }

  const localReport = readLocalReport();
  const ok = failures.length === 0;

  const summary = {
    ok,
    selftestOk: selftest.ok && (selftest.report?.failures?.length ?? 1) === 0,
    maintenance: maintenance?.ok ? maintenance.report : null,
    localMemory: localReport,
    failureCount: failures.length,
    failures: failures.slice(0, 50),
  };

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:tm-check — translation memory');
    console.log(`  selftest: ${summary.selftestOk ? 'OK' : 'FAIL'}`);
    if (maintenance?.ok) {
      console.log(`  maintenance: pruned=${maintenance.report.pruned} revalidated=${maintenance.report.revalidated}`);
    }
    const locales = Object.keys(localReport);
    if (locales.length === 0) {
      console.log('  local memory: empty (no translations remembered yet)');
    } else {
      console.log('  local memory (informational):');
      for (const [locale, entry] of Object.entries(localReport)) {
        console.log(`    - ${locale}: ${entry.entries} entries, ${entry.totalUses} uses`);
      }
    }
    if (failures.length) {
      console.log('\nFailures:');
      for (const failure of failures) console.log(`  - ${failure}`);
    }
    console.log(ok ? '\nResult: OK' : '\nResult: FAIL');
  }

  process.exit(ok ? 0 : 1);
}

main();
