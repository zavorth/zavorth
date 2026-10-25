#!/usr/bin/env node
/**
 * Safety-tier system gate for on-demand translation.
 *
 * Validates the tier policy end to end:
 * 1. config/i18n-safety.json is well-formed and agrees with the behavior of
 *    SafetyTierManager (allowed sources per tier, undeclared-locale policy).
 * 2. Every curated locale (CURATED_LOCALES) classifies as Tier 1 with AI
 *    synthesis refused, including their alias forms (pt-BR, en-US...).
 * 3. Registry locales without translation memory classify as Tier 3
 *    best-effort; undeclared locales follow the configured policy.
 * 4. Curated catalogs exist for the curated pair (non-empty string trees).
 * 5. Tier 1 structural parity holds — runs scripts/i18n-check.mjs and
 *    requires a green exit (the release-blocking parity gate).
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

const MANAGER_PATH = path.join(ROOT, 'src', 'services', 'localization', 'safety-tier-manager.ts');
const CONTRACTS_PATH = path.join(ROOT, 'src', 'services', 'localization', 'localeContracts.ts');
const EN_CATALOG_PATH = path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'en.ts');
const PT_CATALOG_PATH = path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'pt.ts');

const VALID_SOURCES = ['curated', 'translation-memory', 'ai-validated'];
// 'pt' joined the curated pair in phase U1, so its aliases now classify as
// Tier 1; the derived-alias sample moved to a non-curated registry locale.
const TIER1_ALIAS_SAMPLES = ['en-US', 'en-GB', 'pt-BR', 'pt-PT'];
const DERIVED_ALIAS_SAMPLES = ['es-MX', 'es-AR'];
const ALIAS_SAMPLES = [...TIER1_ALIAS_SAMPLES, ...DERIVED_ALIAS_SAMPLES];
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
 * contracts, and curated catalogs, and prints classifications as JSON.
 */
function ensureChecker() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const checkerPath = path.join(LOADER_DIR, 'tier-checker.mjs');
  const checker = [
    "import { pathToFileURL } from 'node:url';",
    "const loadModule = async (filePath) => {",
    "  const mod = await import(pathToFileURL(filePath).href);",
    "  return Object.values(mod).find((v) => v && typeof v === 'object');",
    "};",
    "const { SafetyTierManager } = await import(pathToFileURL(process.env.I18N_SAFETY_MANAGER_PATH).href);",
    "const contracts = await import(pathToFileURL(process.env.I18N_SAFETY_CONTRACTS_PATH).href);",
    "const enCatalog = await loadModule(process.env.I18N_SAFETY_EN_CATALOG_PATH);",
    "const ptCatalog = await loadModule(process.env.I18N_SAFETY_PT_CATALOG_PATH);",
    "const countLeaves = (node) => {",
    "  if (typeof node === 'string') return 1;",
    "  if (node === null || typeof node !== 'object' || Array.isArray(node)) return 0;",
    "  return Object.values(node).reduce((sum, child) => sum + countLeaves(child), 0);",
    "};",
    "const manager = new SafetyTierManager();",
    "const classify = (tag) => manager.resolveSafetyTier(tag);",
    "const curatedLocales = [...contracts.CURATED_LOCALES];",
    "const registry = [...contracts.SUPPORTED_LOCALES];",
    "const rows = {",
    "  curated: curatedLocales.map((tag) => ({ tag, ...classify(tag) })),",
    "  registryNonCurated: registry.filter((l) => !curatedLocales.includes(l)).map((tag) => ({ tag, ...classify(tag) })),",
    "  aliasesTier1: [...process.env.I18N_SAFETY_TIER1_ALIAS_SAMPLES.split(',')].map((tag) => ({ tag, ...classify(tag) })),",
    "  aliasesDerived: [...process.env.I18N_SAFETY_DERIVED_ALIAS_SAMPLES.split(',')].map((tag) => ({ tag, ...classify(tag) })),",
    "  undeclared: [...process.env.I18N_SAFETY_UNDECLARED_SAMPLES.split(',')].map((tag) => ({ tag, ...classify(tag) })),",
    "};",
    "console.log(JSON.stringify({",
    "  curatedLocales,",
    "  registry,",
    "  rows,",
    "  catalogLeaves: { en: countLeaves(enCatalog), pt: countLeaves(ptCatalog) },",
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
        I18N_SAFETY_EN_CATALOG_PATH: EN_CATALOG_PATH,
        I18N_SAFETY_PT_CATALOG_PATH: PT_CATALOG_PATH,
        I18N_SAFETY_TIER1_ALIAS_SAMPLES: TIER1_ALIAS_SAMPLES.join(','),
        I18N_SAFETY_DERIVED_ALIAS_SAMPLES: DERIVED_ALIAS_SAMPLES.join(','),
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
    // Curated locales: Tier 1 with AI synthesis refused.
    for (const row of report.rows.curated) {
      if (row.tier !== 1 || row.curatedLocale !== true || row.allowsAiSynthesis !== false) {
        failures.push(`curated locale ${row.tag} must be Tier 1 with AI synthesis refused (got tier=${row.tier}, allowsAiSynthesis=${row.allowsAiSynthesis})`);
      }
      if (!sourcesEqual(row.allowedSources, config.tiers.tier1.allowedSources)) {
        failures.push(`curated locale ${row.tag} allowedSources must match config.tier1`);
      }
    }

    // Registry locales without TM: Tier 3 best-effort.
    for (const row of report.rows.registryNonCurated) {
      if (row.tier !== 3 || row.declared !== true || row.allowsAiSynthesis !== true || row.lowConfidence !== true) {
        failures.push(`registry locale ${row.tag} must be Tier 3 best-effort (got tier=${row.tier}, declared=${row.declared}, allowsAiSynthesis=${row.allowsAiSynthesis})`);
      }
      if (!sourcesEqual(row.allowedSources, config.tiers.tier3.allowedSources)) {
        failures.push(`registry locale ${row.tag} allowedSources must match config.tier3`);
      }
    }
    if (report.rows.registryNonCurated.length === 0) {
      failures.push('registry must contain at least one non-curated locale');
    }

    // Curated Tier 1 aliases resolve onto Tier 1.
    for (const row of report.rows.aliasesTier1) {
      if (row.tier !== 1 || row.curatedLocale !== true) {
        failures.push(`Tier 1 alias ${row.tag} must resolve onto a Tier 1 curated locale (got tier=${row.tier})`);
      }
    }

    // Derived aliases resolve onto standard registry locale (Tier 3).
    for (const row of report.rows.aliasesDerived) {
      if (row.tier !== 3 || row.curatedLocale !== false) {
        failures.push(`derived alias ${row.tag} must resolve onto a Tier 3 standard locale (got tier=${row.tier})`);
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

    // Curated catalogs carry content.
    if (!report.catalogLeaves || report.catalogLeaves.en <= 0) {
      failures.push('curated en catalog must carry at least one string');
    }
  }

  // Tier 1 structural parity (release-blocking): delegates to i18n:check.
  const parity = spawnSync(process.execPath, [path.join('scripts', 'i18n-check.mjs')], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const parityOk = parity.status === 0;
  if (!parityOk) {
    failures.push('Tier 1 structural parity failed (scripts/i18n-check.mjs)');
  }

  const summary = {
    ok: failures.length === 0,
    configPath: path.relative(ROOT, CONFIG_PATH),
    undeclaredLocalePolicy: config ? config.undeclaredLocalePolicy : null,
    curatedLocales: report ? report.curatedLocales : [],
    registryLocaleCount: report ? report.registry.length : 0,
    aliasSamples: ALIAS_SAMPLES,
    undeclaredSamples: UNDECLARED_SAMPLES,
    curatedCatalogLeaves: report ? report.catalogLeaves : null,
    tier1ParityOk: parityOk,
    failureCount: failures.length,
    failures: failures.slice(0, 100),
  };

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:safety-check — tier system validation');
    console.log(`  config: ${summary.configPath} (policy=${summary.undeclaredLocalePolicy ?? 'unreadable'})`);
    console.log(`  curated locales (Tier 1, AI refused): ${(summary.curatedLocales || []).join(', ') || 'none'}`);
    console.log(`  registry locales: ${summary.registryLocaleCount} (Tier 3 until translation memory lands)`);
    console.log(`  alias samples: ${TIER1_ALIAS_SAMPLES.join(', ')} -> Tier 1 | ${DERIVED_ALIAS_SAMPLES.join(', ')} -> Tier 3`);
    console.log(`  undeclared samples: ${UNDECLARED_SAMPLES.join(', ')} -> policy "${summary.undeclaredLocalePolicy}"`);
    console.log(`  curated catalog leaves: en=${summary.curatedCatalogLeaves?.en ?? '?'}`);
    console.log(`  Tier 1 parity (i18n:check): ${parityOk ? 'OK' : 'FAIL'}`);
    if (failures.length) {
      console.log('\nFailures:');
      for (const failure of failures) console.log(`  - ${failure}`);
    }
    console.log(summary.ok ? '\nResult: OK' : '\nResult: FAIL');
  }

  process.exit(summary.ok ? 0 : 1);
}

main();
