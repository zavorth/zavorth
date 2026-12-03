#!/usr/bin/env node
/**
 * Safety-tier system gate for on-demand translation.
 *
 * Validates the tier policy end to end:
 * 1. config/i18n-safety.json is well-formed and agrees with the behavior of
 *    SafetyTierManager (allowed sources per tier, undeclared-locale policy).
 * 2. Every catalog-backed locale (every registry locale with a builtin
 *    catalog) classifies as Tier 1, including alias forms (pt-BR, en-US...).
 * 3. Declared locales without a catalog classify as Tier 3 best-effort, or
 *    Tier 2 when translation memory covers them; undeclared locales follow
 *    the configured policy.
 * 4. Every registry locale has a builtin catalog with content.
 * 5. Structural parity holds — runs scripts/i18n-check.mjs and requires a
 *    green exit (the release-blocking parity gate).
 *
 * Usage:
 *   node scripts/i18n-safety-check.mjs
 *   node scripts/i18n-safety-check.mjs --json
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const CONFIG_PATH = path.join(ROOT, 'config', 'i18n-safety.json');
const LOADER_DIR = path.join(ROOT, '.tmp', 'i18n-safety-check');

const MANAGER_PATH = path.join(ROOT, 'src', 'i18n', 'localization', 'safety-tier-manager.ts');
const CONTRACTS_PATH = path.join(ROOT, 'src', 'i18n', 'localization', 'localeContracts.ts');
const CATALOGS_PATH = path.join(ROOT, 'src', 'i18n', 'catalogs', 'index.ts');

const VALID_SOURCES = ['catalog', 'translation-memory', 'ai-validated'];
const TIER1_ALIAS_SAMPLES = ['en-US', 'en-GB', 'pt-BR', 'pt-PT', 'es-MX'];
const ALIAS_SAMPLES = [...TIER1_ALIAS_SAMPLES];
const UNDECLARED_SAMPLES = ['xx', 'klingon', 'is'];

const wantJson = process.argv.includes('--json');

function readConfig() {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  } catch (err) {
    return { ok: false, error: `config unreadable: ${err instanceof Error ? err.message : String(err)}` };
  }
  if (parsed === null || typeof parsed !== 'object') {
    return { ok: false, error: 'config must be a JSON object' };
  }
  const record = parsed;
  if (record.undeclaredLocalePolicy !== 'translate-best-effort' && record.undeclaredLocalePolicy !== 'refuse') {
    return { ok: false, error: 'undeclaredLocalePolicy must be "translate-best-effort" or "refuse"' };
  }
  const tiers = record.tiers;
  if (tiers === null || typeof tiers !== 'object') {
    return { ok: false, error: 'tiers must be an object' };
  }
  for (const tierName of ['tier1', 'tier2', 'tier3']) {
    const tier = tiers[tierName];
    if (tier === null || typeof tier !== 'object' || !Array.isArray(tier.allowedSources) || tier.allowedSources.length === 0) {
      return { ok: false, error: `tiers.${tierName}.allowedSources must be a non-empty array` };
    }
    for (const source of tier.allowedSources) {
      if (!VALID_SOURCES.includes(source)) {
        return { ok: false, error: `tiers.${tierName}.allowedSources has invalid source "${source}"` };
      }
    }
  }
  return { ok: true, config: record };
}

/**
 * Generate the tsx-run checker that imports the real TypeScript manager,
 * contracts, and builtin catalogs, and prints classifications as JSON.
 */
function ensureChecker() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const checkerPath = path.join(LOADER_DIR, 'tier-checker.mjs');
  const checker = [
    "import { pathToFileURL } from 'node:url';",
    "const { SafetyTierManager } = await import(pathToFileURL(process.env.I18N_SAFETY_MANAGER_PATH).href);",
    "const contracts = await import(pathToFileURL(process.env.I18N_SAFETY_CONTRACTS_PATH).href);",
    "const catalogs = await import(pathToFileURL(process.env.I18N_SAFETY_CATALOGS_PATH).href);",
    "const countLeaves = (node) => {",
    "  if (typeof node === 'string') return 1;",
    "  if (node === null || typeof node !== 'object' || Array.isArray(node)) return 0;",
    "  return Object.values(node).reduce((sum, child) => sum + countLeaves(child), 0);",
    "};",
    "const manager = new SafetyTierManager();",
    "const classify = (tag) => manager.resolveSafetyTier(tag);",
    "const registry = [...contracts.SUPPORTED_LOCALES];",
    "const catalogBackedLocales = registry.filter((tag) => catalogs.BUILTIN_CATALOGS[tag]);",
    "const withoutCatalog = new SafetyTierManager({ catalogBackedLocales: new Set() });",
    "const withTranslationMemory = new SafetyTierManager({",
    "  catalogBackedLocales: new Set(),",
    "  translationMemoryAvailable: () => true,",
    "});",
    "const rows = {",
    "  catalogBacked: catalogBackedLocales.map((tag) => ({ tag, ...classify(tag) })),",
    "  aliasesTier1: [...process.env.I18N_SAFETY_TIER1_ALIAS_SAMPLES.split(',')].map((tag) => ({ tag, ...classify(tag) })),",
    "  withoutCatalog: registry.map((tag) => ({ tag, ...withoutCatalog.resolveSafetyTier(tag) })),",
    "  withTranslationMemory: registry.map((tag) => ({ tag, ...withTranslationMemory.resolveSafetyTier(tag) })),",
    "  undeclared: [...process.env.I18N_SAFETY_UNDECLARED_SAMPLES.split(',')].map((tag) => ({ tag, ...classify(tag) })),",
    "};",
    "const catalogLeaves = Object.fromEntries(registry.map((tag) => [tag, catalogs.BUILTIN_CATALOGS[tag] ? countLeaves(catalogs.BUILTIN_CATALOGS[tag]) : 0]));",
    "console.log(JSON.stringify({",
    "  catalogBackedLocales,",
    "  registry,",
    "  rows,",
    "  catalogLeaves,",
    "}));",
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
        I18N_SAFETY_MANAGER_PATH: MANAGER_PATH,
        I18N_SAFETY_CONTRACTS_PATH: CONTRACTS_PATH,
        I18N_SAFETY_CATALOGS_PATH: CATALOGS_PATH,
        I18N_SAFETY_TIER1_ALIAS_SAMPLES: TIER1_ALIAS_SAMPLES.join(','),
        I18N_SAFETY_UNDECLARED_SAMPLES: UNDECLARED_SAMPLES.join(','),
      },
    },
  );
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || `exit ${result.status}`).slice(0, 400);
    return { ok: false, error: detail };
  }
  try {
    return { ok: true, report: JSON.parse(result.stdout) };
  } catch (err) {
    return { ok: false, error: `checker report parse failed: ${err instanceof Error ? err.message : String(err)}` };
  }
}

function sourcesEqual(actual, expected) {
  return (
    Array.isArray(actual) &&
    actual.length === expected.length &&
    [...actual].sort().join('|') === [...expected].sort().join('|')
  );
}

function main() {
  const failures = [];

  const configResult = readConfig();
  const config = configResult.ok ? configResult.config : null;
  if (!configResult.ok) failures.push(`config: ${configResult.error}`);

  const checkerResult = runChecker(ensureChecker());
  const report = checkerResult.ok ? checkerResult.report : null;
  if (!checkerResult.ok) failures.push(`tier checker: ${checkerResult.error}`);

  if (config && report) {
    // Catalog-backed locales: Tier 1 with the same source chain for everyone.
    for (const row of report.rows.catalogBacked) {
      if (row.tier !== 1 || row.catalogBackedLocale !== true) {
        failures.push(`catalog-backed locale ${row.tag} must be Tier 1 (got tier=${row.tier}, catalogBackedLocale=${row.catalogBackedLocale})`);
      }
      if (!sourcesEqual(row.allowedSources, config.tiers.tier1.allowedSources)) {
        failures.push(`catalog-backed locale ${row.tag} allowedSources must match config.tier1`);
      }
    }
    if (report.rows.catalogBacked.length !== report.registry.length) {
      failures.push('every registry locale must have a builtin catalog');
    }

    // Declared locales without a catalog: Tier 3 best-effort.
    for (const row of report.rows.withoutCatalog) {
      if (row.tier !== 3 || row.declared !== true || row.allowsAiSynthesis !== true || row.lowConfidence !== true) {
        failures.push(`locale ${row.tag} without a catalog must be Tier 3 best-effort (got tier=${row.tier}, declared=${row.declared}, allowsAiSynthesis=${row.allowsAiSynthesis})`);
      }
      if (!sourcesEqual(row.allowedSources, config.tiers.tier3.allowedSources)) {
        failures.push(`locale ${row.tag} without a catalog allowedSources must match config.tier3`);
      }
    }

    // Tier 2: declared locale without a catalog but covered by translation memory.
    for (const row of report.rows.withTranslationMemory) {
      if (row.tier !== 2 || row.declared !== true || row.allowsAiSynthesis !== true || row.lowConfidence !== false) {
        failures.push(`locale ${row.tag} with translation memory must be Tier 2 (got tier=${row.tier}, allowsAiSynthesis=${row.allowsAiSynthesis})`);
      }
      if (!sourcesEqual(row.allowedSources, config.tiers.tier2.allowedSources)) {
        failures.push(`locale ${row.tag} with translation memory allowedSources must match config.tier2`);
      }
    }

    // Tier 1 aliases resolve onto Tier 1.
    for (const row of report.rows.aliasesTier1) {
      if (row.tier !== 1 || row.catalogBackedLocale !== true) {
        failures.push(`Tier 1 alias ${row.tag} must resolve onto a Tier 1 catalog-backed locale (got tier=${row.tier})`);
      }
    }

    // Undeclared locales follow the configured policy.
    const undeclaredAllowed = config.undeclaredLocalePolicy === 'translate-best-effort';
    for (const row of report.rows.undeclared) {
      if (row.tier !== 3 || row.declared !== false) {
        failures.push(`undeclared tag ${row.tag} must be Tier 3 and undeclared (got tier=${row.tier}, declared=${row.declared})`);
      }
      if (row.allowsAiSynthesis !== undeclaredAllowed) {
        failures.push(`undeclared tag ${row.tag} allowsAiSynthesis=${row.allowsAiSynthesis} disagrees with policy "${config.undeclaredLocalePolicy}"`);
      }
    }

    // Tier 2 config declares translation memory in its source chain.
    const tier2 = config.tiers.tier2.allowedSources;
    if (!tier2.includes('translation-memory') || !tier2.includes('ai-validated')) {
      failures.push('config.tiers.tier2.allowedSources must include translation-memory and ai-validated');
    }

    // Tier 1 config must allow the catalog and validated AI gap filling.
    const tier1 = config.tiers.tier1.allowedSources;
    if (!tier1.includes('catalog') || !tier1.includes('ai-validated')) {
      failures.push('config.tiers.tier1.allowedSources must include catalog and ai-validated');
    }

    // Every registry locale carries a non-empty builtin catalog.
    for (const tag of report.registry) {
      if (!report.catalogLeaves || report.catalogLeaves[tag] <= 0) {
        failures.push(`builtin catalog for ${tag} must carry at least one string`);
      }
    }
  }

  // Structural parity (release-blocking): delegates to i18n:check.
  const parity = spawnSync(process.execPath, [path.join('scripts', 'i18n-check.mjs')], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const parityOk = parity.status === 0;
  if (!parityOk) {
    failures.push('structural parity failed (scripts/i18n-check.mjs)');
  }

  const summary = {
    ok: failures.length === 0,
    configPath: path.relative(ROOT, CONFIG_PATH),
    undeclaredLocalePolicy: config ? config.undeclaredLocalePolicy : null,
    catalogBackedLocales: report ? report.catalogBackedLocales : [],
    registryLocaleCount: report ? report.registry.length : 0,
    aliasSamples: ALIAS_SAMPLES,
    undeclaredSamples: UNDECLARED_SAMPLES,
    catalogLeaves: report ? report.catalogLeaves : null,
    tier1ParityOk: parityOk,
    failureCount: failures.length,
    failures: failures.slice(0, 100),
  };

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:safety-check — tier system validation');
    console.log(`  config: ${summary.configPath} (policy=${summary.undeclaredLocalePolicy ?? 'unreadable'})`);
    console.log(`  catalog-backed locales (Tier 1): ${(summary.catalogBackedLocales || []).join(', ') || 'none'}`);
    console.log(`  registry locales: ${summary.registryLocaleCount} (Tier 2/3 only when a locale has no catalog)`);
    console.log(`  alias samples: ${TIER1_ALIAS_SAMPLES.join(', ')} -> Tier 1`);
    console.log(`  undeclared samples: ${UNDECLARED_SAMPLES.join(', ')} -> policy "${summary.undeclaredLocalePolicy}"`);
    console.log(`  builtin catalog leaves: ${Object.entries(summary.catalogLeaves ?? {}).map(([tag, count]) => `${tag}=${count}`).join(', ')}`);
    console.log(`  structural parity (i18n:check): ${parityOk ? 'OK' : 'FAIL'}`);
    if (failures.length) {
      console.log('\nFailures:');
      for (const failure of failures) console.log(`  - ${failure}`);
    }
    console.log(summary.ok ? '\nResult: OK' : '\nResult: FAIL');
  }

  process.exit(summary.ok ? 0 : 1);
}

main();
