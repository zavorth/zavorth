#!/usr/bin/env node
/**
 * i18n completeness check for product-critical locales (en + pt).
 *
 * Source of truth: the migrated legacy TS catalogs under
 * src/services/localization/catalogs/legacy/ (the YAML namespace files under
 * src/i18n/locales were retired and now resolve through these catalogs).
 *
 * - Loads the en/pt legacy catalog sections (cli, common, desktop, trust-loop)
 * - Flattens nested keys
 * - Requires en keys present in pt for required namespaces
 * - Requires Trust Loop product keys in the en trust-loop namespace
 *
 * Usage:
 *   node scripts/i18n-check.mjs
 *   node scripts/i18n-check.mjs --json
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const REQUIRED_LOCALES = ['en', 'pt'];
const REQUIRED_NAMESPACES = ['cli', 'common', 'desktop', 'trust-loop'];

/** Product language keys that must exist under en trust-loop (flattened). */
const REQUIRED_TRUST_LOOP_KEYS = [
  'proof.title',
  'proof.ledger',
  'proof.empty',
  'approval.title',
  'approval.decide',
  'riskBudget.title',
  'riskBudget.observer',
  'riskBudget.operator',
  'riskBudget.autopilot',
  'changePreview.title',
  'changePreview.limited',
  'memoryPrivacy.title',
  'memoryPrivacy.why',
  'memoryPrivacy.forget',
  'honesty.live',
  'honesty.catalogOnly',
  'honesty.needsSetup',
  'absorb.riskReport',
  'absorb.quarantine',
  'migration.title',
  'migration.profile',
];

const wantJson = process.argv.includes('--json');

function flattenKeys(obj, prefix = '') {
  const keys = [];
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return keys;
  }
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') {
      keys.push(full);
    } else if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenKeys(v, full));
    }
  }
  return keys;
}

/**
 * Load the legacy catalog section for one locale from the TS source of truth.
 * Uses a generated loader module so no build step or top-level await is required.
 */
const LOADER_DIR = path.join(ROOT, '.tmp', 'i18n-check');

function ensureLoader() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const loaderPath = path.join(LOADER_DIR, 'catalog-loader.mjs');
  const loader = [
    "import { pathToFileURL } from 'node:url';",
    "const mod = await import(pathToFileURL(process.env.I18N_CHECK_CATALOG_PATH).href);",
    "const named = Object.values(mod).find((v) => v && typeof v === 'object');",
    "console.log(JSON.stringify(named ?? mod.default ?? mod));",
    '',
  ].join('\n');
  fs.writeFileSync(loaderPath, loader);
  return loaderPath;
}

function loadLegacyCatalog(locale) {
  const catalogPath = path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'legacy', `${locale}.ts`);
  if (!fs.existsSync(catalogPath)) {
    return { exists: false, data: null, error: `catalog file missing: ${catalogPath}` };
  }
  ensureLoader();
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), ensureLoader()],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, I18N_CHECK_CATALOG_PATH: catalogPath },
    },
  );
  if (result.status !== 0) {
    return {
      exists: true,
      data: null,
      error: (result.stderr || result.stdout || `exit ${result.status}`).slice(0, 400),
    };
  }
  try {
    const data = JSON.parse(result.stdout);
    return { exists: true, data, error: null };
  } catch (err) {
    return { exists: true, data: null, error: `catalog parse failed: ${err instanceof Error ? err.message : String(err)}` };
  }
}

function main() {
  const namespaces = {};
  const missingInPt = [];
  const missingTrustLoop = [];
  const loadErrors = [];
  let enKeyCount = 0;
  let ptKeyCount = 0;
  let okPairs = 0;

  const en = loadLegacyCatalog('en');
  const pt = loadLegacyCatalog('pt');
  if (!en.exists) loadErrors.push(`en: ${en.error}`);
  if (!pt.exists) loadErrors.push(`pt: ${pt.error}`);

  for (const ns of REQUIRED_NAMESPACES) {
    const enSection = en.data?.[ns];
    const ptSection = pt.data?.[ns];
    const enKeys = enSection ? flattenKeys(enSection) : [];
    const ptKeys = ptSection ? flattenKeys(ptSection) : [];
    const ptSet = new Set(ptKeys);

    namespaces[ns] = {
      en: { keyCount: enKeys.length },
      pt: { keyCount: ptKeys.length },
      missingInPt: [],
    };

    enKeyCount += enKeys.length;
    ptKeyCount += ptKeys.length;

    for (const key of enKeys) {
      if (!ptSet.has(key)) {
        const entry = `${ns}.${key}`;
        missingInPt.push(entry);
        namespaces[ns].missingInPt.push(key);
      } else {
        okPairs += 1;
      }
    }

    if (ns === 'trust-loop') {
      const enSet = new Set(enKeys);
      for (const key of REQUIRED_TRUST_LOOP_KEYS) {
        if (!enSet.has(key)) {
          missingTrustLoop.push(key);
        }
      }
    }
  }

  const failed =
    loadErrors.length > 0
    || missingInPt.length > 0
    || missingTrustLoop.length > 0;

  const summary = {
    ok: !failed,
    locales: REQUIRED_LOCALES,
    source: 'src/services/localization/catalogs/legacy/{en,pt}.ts',
    namespaces: REQUIRED_NAMESPACES,
    enKeyCount,
    ptKeyCount,
    okPairs,
    missingInPtCount: missingInPt.length,
    missingTrustLoopCount: missingTrustLoop.length,
    loadErrorsCount: loadErrors.length,
    missingInPt: missingInPt.slice(0, 200),
    missingTrustLoop,
    loadErrors,
    byNamespace: namespaces,
  };

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:check — en / pt completeness (legacy TS catalogs)');
    console.log(`  namespaces: ${REQUIRED_NAMESPACES.join(', ')}`);
    console.log(`  en keys: ${enKeyCount}`);
    console.log(`  pt keys: ${ptKeyCount}`);
    console.log(`  matched en→pt pairs: ${okPairs}`);
    console.log(`  missing in pt: ${missingInPt.length}`);
    console.log(`  missing required trust-loop (en): ${missingTrustLoop.length}`);
    console.log(`  load errors: ${loadErrors.length}`);

    if (loadErrors.length) {
      console.log('\nLoad errors:');
      for (const e of loadErrors) console.log(`  - ${e}`);
    }
    if (missingTrustLoop.length) {
      console.log('\nRequired Trust Loop keys missing from en trust-loop:');
      for (const k of missingTrustLoop) console.log(`  - ${k}`);
    }
    if (missingInPt.length) {
      console.log('\nKeys present in en but missing in pt:');
      for (const k of missingInPt.slice(0, 50)) console.log(`  - ${k}`);
      if (missingInPt.length > 50) {
        console.log(`  - and ${missingInPt.length - 50} more`);
      }
    }

    console.log(failed ? '\nResult: FAIL' : '\nResult: OK');
  }

  process.exit(failed ? 1 : 0);
}

main();
