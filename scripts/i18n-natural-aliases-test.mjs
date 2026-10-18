#!/usr/bin/env node
/**
 * Natural-aliases gate (checklist §8 row 11).
 *
 * Validates the colloquial locale names (Phase 8) end to end:
 * 1. Map health: every natural alias maps to exactly one canonical registry
 *    locale, keys are lowercase/trimmed words, and no key collides with a
 *    registry tag or a regional alias (precedence stays unambiguous).
 * 2. Resolution: "brasileiro"/"americano"/"europeu" resolve exactly like
 *    "pt-BR"/"en-US"/"pt-PT" through every language entry point, with case,
 *    accent, whitespace, and locale-suffix tolerance.
 * 3. Funnels: the facade detector, the safety tiers, the user preference
 *    ladder, and the control shell all resolve natural names through the
 *    single resolveLocaleTag funnel.
 *
 * Usage:
 *   node scripts/i18n-natural-aliases-test.mjs
 *   node scripts/i18n-natural-aliases-test.mjs --json
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const MODULES = {
  contracts: path.join(ROOT, 'src', 'services', 'localization', 'localeContracts.ts'),
  detector: path.join(ROOT, 'src', 'i18n', 'localeDetector.ts'),
  safety: path.join(ROOT, 'src', 'services', 'localization', 'safety-tier-manager.ts'),
  preferences: path.join(ROOT, 'src', 'services', 'localization', 'ZavorthUserLocalePreferenceService.ts'),
  shell: path.join(ROOT, 'src', 'services', 'localization', 'session-locale.ts'),
  session: path.join(ROOT, 'src', 'services', 'localization', 'session-locale.ts'),
};

const LOADER_DIR = path.join(ROOT, '.tmp', 'i18n-natural-aliases-test');

const wantJson = process.argv.includes('--json');

function ensureChecker() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const checkerPath = path.join(LOADER_DIR, 'natural-aliases-checker.mjs');
  const checker = [
    "import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';",
    "import { tmpdir } from 'node:os';",
    "import { join } from 'node:path';",
    "import { pathToFileURL } from 'node:url';",
    "const contracts = await import(pathToFileURL(process.env.I18N_NA_CONTRACTS_MODULE).href);",
    "const { normalizeLocale } = await import(pathToFileURL(process.env.I18N_NA_DETECTOR_MODULE).href);",
    "const { SafetyTierManager } = await import(pathToFileURL(process.env.I18N_NA_SAFETY_MODULE).href);",
    "const { ZavorthUserLocalePreferenceService } = await import(pathToFileURL(process.env.I18N_NA_PREFERENCES_MODULE).href);",
    "const shell = await import(pathToFileURL(process.env.I18N_NA_SHELL_MODULE).href);",
    "const { InMemorySessionLocaleStore, configureSessionLocaleStore } = await import(pathToFileURL(process.env.I18N_NA_SESSION_MODULE).href);",
    "const failures = [];",
    "const expect = (condition, message) => { if (!condition) failures.push(message); };",
    "",
    "// 1. Map health: one-to-one, registry-owned values, shape-disjoint keys.",
    "const naturalEntries = Object.entries(contracts.NATURAL_LOCALE_ALIASES);",
    "const registry = new Set(contracts.SUPPORTED_LOCALES);",
    "const regionalKeys = new Set(Object.keys(contracts.LOCALE_ALIASES));",
    "expect(naturalEntries.length > 0, 'the natural alias map must not be empty');",
    "const seenKeys = new Set();",
    "for (const [key, value] of naturalEntries) {",
    "  expect(registry.has(value), `natural alias '${key}' must map to a registry locale (got '${value}')`);",
    "  expect(!registry.has(key), `natural alias '${key}' collides with a registry tag`);",
    "  expect(!regionalKeys.has(key), `natural alias '${key}' collides with a regional alias`);",
    "  expect(key === key.trim().toLowerCase() && key.length > 0, `natural alias key '${key}' must be a trimmed lowercase word`);",
    "  expect(!seenKeys.has(key), `natural alias key '${key}' must be unique`);",
    "  seenKeys.add(key);",
    "}",
    "",
    "// 2. Resolution: natural names behave exactly like their tag forms.",
    "expect(contracts.resolveLocaleTag('brasileiro') === 'pt', 'brasileiro must resolve to pt');",
    "expect(contracts.resolveLocaleTag('americano') === 'en', 'americano must resolve to en');",
    "expect(contracts.resolveLocaleTag('europeu') === 'pt', 'europeu must resolve to pt');",
    "expect(contracts.resolveLocaleTag('Brasileiro') === 'pt', 'natural aliases must be case-insensitive');",
    "expect(contracts.resolveLocaleTag('  BRASILEIRO  ') === 'pt', 'natural aliases must tolerate whitespace and case');",
    "expect(contracts.resolveLocaleTag('Português') === 'pt', 'accented natural aliases must resolve');",
    "expect(contracts.resolveLocaleTag('brasileiro.UTF-8') === 'pt', 'natural aliases must tolerate locale suffixes');",
    "",
    "// 3. Precedence: tags and regional aliases always win; unknowns stay null.",
    "expect(contracts.resolveLocaleTag('pt') === 'pt', 'canonical tags must resolve unchanged');",
    "expect(contracts.resolveLocaleTag('pt-BR') === 'pt', 'regional aliases must resolve unchanged');",
    "expect(contracts.resolveLocaleTag('en-US') === 'en', 'regional en-US must resolve unchanged');",
    "expect(contracts.resolveLocaleTag('klingon') === null, 'unknown colloquial terms must stay unresolved');",
    "",
    "// 4. Funnels: every language entry point resolves natural names.",
    "expect(normalizeLocale('brasileiro') === 'pt', 'the facade detector must resolve natural names');",
    "expect(normalizeLocale('klingon') === 'klingon', 'unknown tags must still pass through for best-effort resolution');",
    "",
    "// 5. Endonym resolution (data-driven): every registry locale resolves by",
    "// its own native name, case-insensitively.",
    "for (const [locale, endonym] of Object.entries(contracts.LOCALE_ENDONYMS)) {",
    "  expect(contracts.resolveLocaleTag(endonym) === locale, `endonym '${endonym}' must resolve to ${locale}`);",
    "  expect(contracts.resolveLocaleTag(endonym.toUpperCase()) === locale, `endonym '${endonym}' must resolve case-insensitively`);",
    "}",
    "expect(contracts.resolveLocaleTag('francais') === 'fr', 'endonym matching must be accent-insensitive');",
    "expect(contracts.resolveLocaleTag('espanol') === 'es', 'unaccented endonym match must work');",
    "expect(contracts.resolveLocaleTag('Bahasa Indonesia') === 'id', 'multi-word endonyms must resolve');",
    "expect(contracts.resolveLocaleTag('français') === 'fr', 'french endonym must resolve');",
    "",
    "// 6. Endonym index health: bijective under the fold, no collisions with",
    "// registry tags, regional aliases, or hand-curated colloquial keys.",
    "const fold = (text) => text.trim().toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');",
    "const seenEndonymKeys = new Map();",
    "for (const [locale, endonym] of Object.entries(contracts.LOCALE_ENDONYMS)) {",
    "  const key = fold(endonym);",
    "  const previous = seenEndonymKeys.get(key);",
    "  expect(previous === undefined || previous === locale, `folded endonym '${key}' collides between ${previous} and ${locale}`);",
    "  seenEndonymKeys.set(key, locale);",
    "  expect(!registry.has(key), `folded endonym '${key}' collides with registry tag`);",
    "  expect(!regionalKeys.has(key), `folded endonym '${key}' collides with regional alias`);",
    "}",
    "for (const [key, locale] of Object.entries(contracts.NATURAL_LOCALE_ALIASES)) {",
    "  const endonymLocale = seenEndonymKeys.get(fold(key));",
    "  expect(endonymLocale === undefined || endonymLocale === locale, `colloquial key '${key}' conflicts with the endonym for ${endonymLocale}`);",
    "}",
    "expect(normalizeLocale('français') === 'fr', 'the facade detector must resolve endonyms');",
    "const tier = new SafetyTierManager().resolveSafetyTier('brasileiro');",
    "expect(tier.canonical === 'pt' && tier.curatedLocale === false && tier.tier === 3,",
    "  'brasileiro must resolve onto canonical pt as standard Tier 3 locale');",
    "const americanoTier = new SafetyTierManager().resolveSafetyTier('americano');",
    "expect(americanoTier.canonical === 'en' && americanoTier.curatedLocale === true && americanoTier.tier === 1, 'americano must reach the Tier 1 en source of truth');",
    "const prefDir = mkdtempSync(join(tmpdir(), 'zavorth-natural-aliases-'));",
    "try {",
    "  const preferences = new ZavorthUserLocalePreferenceService({ storageDir: prefDir });",
    "  expect(await preferences.resolveUserLocale('user-a', 'brasileiro') === 'pt', 'the preference ladder must learn natural signals as canonical tags');",
    "  const prefFile = join(prefDir, 'user-locales.json');",
    "  expect(existsSync(prefFile), 'learning a natural signal must persist the canonical tag');",
    "  expect(JSON.parse(readFileSync(prefFile, 'utf8'))['user-a'] === 'pt', 'the persisted value must be the canonical tag, not the word');",
    "} finally {",
    "  rmSync(prefDir, { recursive: true, force: true });",
    "}",
    "configureSessionLocaleStore(new InMemorySessionLocaleStore({ ttlMs: null }));",
    "shell.setShellSessionLocale('brasileiro');",
    "expect(shell.detectShellLocaleTag() === 'pt', 'the control shell must switch on natural names');",
    "shell.clearShellSessionLocale();",
    "",
    "console.log(JSON.stringify({ failures }));",
    '',
  ].join('\n');
  fs.writeFileSync(checkerPath, checker);
  return checkerPath;
}

function runChecker(checkerPath) {
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), checkerPath],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        I18N_NA_CONTRACTS_MODULE: MODULES.contracts,
        I18N_NA_DETECTOR_MODULE: MODULES.detector,
        I18N_NA_SAFETY_MODULE: MODULES.safety,
        I18N_NA_PREFERENCES_MODULE: MODULES.preferences,
        I18N_NA_SHELL_MODULE: MODULES.shell,
        I18N_NA_SESSION_MODULE: MODULES.session,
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

function main() {
  const failures = [];
  const checkerResult = runChecker(ensureChecker());
  if (!checkerResult.ok) {
    failures.push(`selftest could not run: ${checkerResult.error}`);
  } else {
    failures.push(...(checkerResult.report.failures ?? []));
  }

  const ok = failures.length === 0;
  const summary = {
    ok,
    failureCount: failures.length,
    failures: failures.slice(0, 50),
  };

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:natural-aliases-test — colloquial locale names');
    console.log('  scenarios: map health (1:1, registry-owned, no collisions), resolution with case/accent/suffix');
    console.log('             tolerance, precedence (curated > regional > colloquial), and the entry-point funnels');
    if (failures.length) {
      console.log('\nFailures:');
      for (const failure of failures) console.log(`  - ${failure}`);
    }
    console.log(ok ? '\nResult: OK' : '\nResult: FAIL');
  }

  process.exit(ok ? 0 : 1);
}

main();
