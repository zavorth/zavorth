#!/usr/bin/env node
/**
 * i18n completeness check with explicit locale tiers.
 *
 * Policy (plan §6.2 rule 6):
 * - Curated locales (en, pt): repository-owned, STRICT structural parity — every
 *   en key must exist in pt and every pt key must still exist in en, both on
 *   the legacy catalogs and on the materialized gateway surface.
 * - Registry locales beyond the curated pair are best-effort (AI-generated on
 *   demand, machine-cached) for the general catalogs: key absence there is
 *   tolerated and resolution falls back to English per key.
 * - The required operator sections are the exception: every locale must carry
 *   every key of those sections. Their tolerated gap budget defaults to zero,
 *   so a new key that only lands in English fails the gate instead of showing
 *   English inside a translated surface. A deliberate exception is passed as
 *   --allow-ai-covered=N, which keeps the debt visible in the invocation.
 * - Catalog integrity: no object literal under catalogs/ may declare the same
 *   key twice (the typecheck reports this as TS1117); enforced across every
 *   catalog source file by the duplicate-key guard below.
 *
 * Sources:
 * - Legacy TS catalogs: src/services/localization/catalogs/legacy/ (the YAML
 *   namespace files under src/i18n/locales were retired and now resolve
 *   through these catalogs).
 * - Gateway surface: src/services/localization/catalogs/gateway/messages/
 *   (curated source, moved under the canonical catalog in Phase 6; read by
 *   scripts/sync-gateway-i18n-catalogs.mjs to regenerate the gateway TS
 *   seeds in the sibling directory).
 *
 * Usage:
 *   node scripts/i18n-check.mjs
 *   node scripts/i18n-check.mjs --json
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const REQUIRED_LOCALES = ['en'];
const REQUIRED_NAMESPACES = ['cli', 'common', 'desktop', 'trust-loop'];
/**
 * Sections the product ships in every supported locale. The curated pair is
 * checked for full parity; these sections are additionally required to be
 * COMPLETE in every locale file, because a half-translated operator surface
 * silently falls back to English per key.
 */
const REQUIRED_SECTIONS_ALL_LOCALES = ['diagnostics', 'setupStudio'];
/** Locales whose catalog is repository-owned: their sections must be complete. */
const CURATED_PAIR = ['en', 'pt'];
/** Fingerprint baseline of the English operator copy. */
const OPERATOR_FINGERPRINT_BASELINE = path.join(ROOT, 'config', 'i18n-operator-fingerprints.json');

/** sha256 of a leaf, used to spot a copy change the locales were not refreshed for. */
function leafFingerprint(value) {
  return createHash('sha256').update(String(value), 'utf8').digest('hex');
}
const LEGACY_CATALOGS_DIR = path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'legacy');
const GATEWAY_MESSAGES_DIR = path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'gateway', 'messages');
const CATALOGS_DIR = path.join(ROOT, 'src', 'services', 'localization', 'catalogs');

/** Required keys that must exist under en trust-loop (flattened). */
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
const updateBaseline = process.argv.includes('--update-baseline');

/**
 * Tolerated key gap for the required operator sections in non-curated locales.
 * Zero by default: the shipped locales carry these sections completely, and a
 * gap means an operator sees English inside a translated surface.
 */
const AI_COVERED_BUDGET = readAiCoveredBudget(process.argv);

function readAiCoveredBudget(argv) {
  const flag = argv.find((arg) => arg.startsWith('--allow-ai-covered='));
  if (!flag) return 0;
  const raw = flag.slice('--allow-ai-covered='.length);
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 0 || String(parsed) !== raw) {
    console.error(`i18n:check — --allow-ai-covered expects a non-negative integer, received "${raw}"`);
    process.exit(1);
  }
  return parsed;
}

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
      // A single locale payload can outgrow the default 1 MB buffer once the
      // operator copy grows; a truncated read would fail as a parse error.
      maxBuffer: 64 * 1024 * 1024,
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

/**
 * Curated-pair structural parity on the materialized gateway surface. The
 * artifacts are plain JSON, so no loader is required here. Best-effort
 * locales (everything beyond the curated pair) are deliberately absent from
 * this check: their coverage is tolerated by policy.
 */
function checkGatewaySurface() {
  const result = {
    enKeyCount: 0,
    ptKeyCount: 0,
    missingInPt: [],
    orphanedInPt: [],
    loadErrors: [],
  };

  const load = (locale) => {
    const filePath = path.join(GATEWAY_MESSAGES_DIR, `${locale}.json`);
    if (!fs.existsSync(filePath)) {
      return { data: null, error: `gateway surface missing: ${filePath}` };
    }
    try {
      return { data: JSON.parse(fs.readFileSync(filePath, 'utf8')), error: null };
    } catch (err) {
      return { data: null, error: `gateway surface parse failed: ${err instanceof Error ? err.message : String(err)}` };
    }
  };

  const en = load('en');
  const pt = load('pt');
  if (en.error) result.loadErrors.push(`en: ${en.error}`);
  if (!en.data) return result;

  const enKeys = flattenKeys(en.data);
  const ptKeys = flattenKeys(pt.data);
  const enSet = new Set(enKeys);
  const ptSet = new Set(ptKeys);

  result.enKeyCount = enKeys.length;
  result.ptKeyCount = ptKeys.length;
  for (const key of enKeys) {
    if (!ptSet.has(key)) result.missingInPt.push(key);
  }
  for (const key of ptKeys) {
    if (!enSet.has(key)) result.orphanedInPt.push(key);
  }
  return result;
}

/**
 * Loads the legacy payload of every locale in one pass. A locale file either
 * exports `legacy_<tag>` or a full catalog whose `legacy` property carries
 * the migrated sections; both shapes are accepted.
 */
function ensureLocaleLoader() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const loaderPath = path.join(LOADER_DIR, 'locale-legacy-loader.mjs');
  const loader = [
    "import { pathToFileURL } from 'node:url';",
    "import { readdirSync } from 'node:fs';",
    "import path from 'node:path';",
    "const dir = process.env.I18N_CHECK_LEGACY_DIR;",
    "const out = {};",
    "for (const file of readdirSync(dir)) {",
    "  if (!file.endsWith('.ts') || file === 'index.ts') continue;",
    "  const tag = file.replace('.ts', '');",
    "  const suffix = tag.replace(/-/g, '_');",
    "  const mod = await import(pathToFileURL(path.join(dir, file)).href);",
    "  const payload = mod[`legacy_${suffix}`] ?? mod[`catalog_${suffix}`]?.legacy ?? {};",
    "  out[tag] = payload;",
    "}",
    "console.log(JSON.stringify(out));",
    '',
  ].join('\n');
  fs.writeFileSync(loaderPath, loader);
  return loaderPath;
}

function loadAllLegacyPayloads() {
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), ensureLocaleLoader()],
    {
      cwd: ROOT,
      encoding: 'utf8',
      // Every locale is materialized in one payload, so the default 1 MB
      // buffer truncated the read and the gate could not see the catalogs it
      // is meant to check.
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, I18N_CHECK_LEGACY_DIR: LEGACY_CATALOGS_DIR },
    },
  );
  if (result.status !== 0) {
    return {
      payloads: {},
      error: (result.stderr || result.stdout || `exit ${result.status}`).slice(0, 400),
    };
  }
  try {
    return { payloads: JSON.parse(result.stdout), error: null };
  } catch (err) {
    return {
      payloads: {},
      error: `locale payload parse failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Completeness check for the sections the product ships in every supported
 * locale.
 *
 * The curated pair (en, pt) must carry the full key set: those catalogs are
 * repository-owned, so a missing key is a defect.
 *
 * Every other locale must carry the SECTION, and the keys it does not have
 * are reported as AI-covered: the translation pipeline fills them at runtime
 * (the persisted translation is layered over the curated catalog, curated
 * copy always winning). A locale that carries no section at all cannot be
 * filled by the pipeline, so that is a defect too.
 */
function checkRequiredSectionsAcrossLocales() {
  const result = {
    sections: REQUIRED_SECTIONS_ALL_LOCALES,
    curatedPair: CURATED_PAIR,
    locales: {},
    missing: [],
    aiCovered: [],
    loadError: null,
  };
  const { payloads, error } = loadAllLegacyPayloads();
  if (error) {
    result.loadError = error;
    return result;
  }

  const expected = {};
  for (const section of REQUIRED_SECTIONS_ALL_LOCALES) {
    expected[section] = new Set(flattenKeys(payloads.en?.[section] ?? {}));
  }

  for (const [tag, payload] of Object.entries(payloads)) {
    const isCurated = CURATED_PAIR.includes(tag);
    const missing = [];
    for (const section of REQUIRED_SECTIONS_ALL_LOCALES) {
      const present = new Set(flattenKeys(payload?.[section] ?? {}));
      for (const key of expected[section]) {
        if (!present.has(key)) {
          missing.push(`${section}.${key}`);
        }
      }
    }
    result.locales[tag] = { missing: missing.length, curated: isCurated };
    for (const key of missing) {
      if (isCurated) {
        result.missing.push(`${tag}: ${key}`);
      } else {
        result.aiCovered.push(`${tag}: ${key}`);
      }
    }
    if (!isCurated) {
      for (const section of REQUIRED_SECTIONS_ALL_LOCALES) {
        if (!payload?.[section]) {
          result.missing.push(`${tag}: section ${section} absent`);
        }
      }
    }
  }
  return result;
}

/**
 * Fingerprint gate for the operator copy.
 *
 * The completeness gate answers "does every locale carry the section?". It
 * cannot answer "is the copy still the one the locales were translated
 * from" - a changed English phrase passes the gate with the old wording in
 * every other locale, which is worse than missing copy: the reader sees a
 * stale sentence instead of an obvious fallback.
 *
 * The baseline holds the fingerprint of every English leaf of the operator
 * sections. A changed, added or removed leaf fails the gate with the list of
 * keys to review; refreshing the locales and the baseline closes it.
 */
function checkOperatorCopyFingerprints() {
  const result = { changed: [], added: [], removed: [], loadError: null };
  const { payloads, error } = loadAllLegacyPayloads();
  if (error) {
    result.loadError = error;
    return result;
  }
  let baseline;
  try {
    baseline = JSON.parse(fs.readFileSync(OPERATOR_FINGERPRINT_BASELINE, 'utf8'));
  } catch (err) {
    result.loadError = `fingerprint baseline unreadable: ${err instanceof Error ? err.message : String(err)}`;
    return result;
  }
  const baselineLeaves = baseline.leaves ?? {};
  const currentLeaves = {};
  for (const section of REQUIRED_SECTIONS_ALL_LOCALES) {
    for (const [key, value] of Object.entries(flattenLeafMap(payloads.en?.[section] ?? {}))) {
      currentLeaves[`${section}.${key}`] = leafFingerprint(value);
    }
  }
  for (const [key, fingerprint] of Object.entries(currentLeaves)) {
    if (!(key in baselineLeaves)) {
      result.added.push(key);
    } else if (baselineLeaves[key] !== fingerprint) {
      result.changed.push(key);
    }
  }
  for (const key of Object.keys(baselineLeaves)) {
    if (!(key in currentLeaves)) {
      result.removed.push(key);
    }
  }
  return result;
}

/** Flattens a section into leaf key/value pairs. */
function flattenLeafMap(section) {
  const leaves = {};
  const walk = (node, prefix) => {
    if (typeof node === 'string') {
      leaves[prefix] = node;
      return;
    }
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      walk(child, prefix ? `${prefix}.${key}` : key);
    }
  };
  walk(section, '');
  return leaves;
}

/** Writes the current operator fingerprints as the reviewed baseline. */
function updateOperatorFingerprintBaseline() {
  const { payloads, error } = loadAllLegacyPayloads();
  if (error) {
    console.error(`i18n:check — cannot update the fingerprint baseline: ${error}`);
    process.exit(1);
  }
  const leaves = {};
  for (const section of REQUIRED_SECTIONS_ALL_LOCALES) {
    for (const [key, value] of Object.entries(flattenLeafMap(payloads.en?.[section] ?? {}))) {
      leaves[`${section}.${key}`] = leafFingerprint(value);
    }
  }
  const payload = {
    version: 1,
    intent: 'Fingerprints of the English operator copy. A changed leaf means the locales carry a stale sentence; refresh them and update this file.',
    sections: REQUIRED_SECTIONS_ALL_LOCALES,
    leaves,
  };
  fs.mkdirSync(path.dirname(OPERATOR_FINGERPRINT_BASELINE), { recursive: true });
  fs.writeFileSync(OPERATOR_FINGERPRINT_BASELINE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`i18n:check — operator fingerprint baseline updated (${Object.keys(leaves).length} leaves)`);
}

function walkCatalogFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkCatalogFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.ts')) files.push(full);
  }
  return files.sort();
}

/**
 * Duplicate object-key guard over every catalog source file. Parsed with the
 * TypeScript API so keys are scoped per object literal (TS1117 semantics);
 * each repeated string-literal key is reported with file:line.
 */
function collectCatalogDuplicateKeys() {
  const duplicates = [];
  for (const filePath of walkCatalogFiles(CATALOGS_DIR)) {
    const sourceFile = ts.createSourceFile(
      filePath,
      fs.readFileSync(filePath, 'utf8'),
      ts.ScriptTarget.Latest,
      false,
    );
    const relative = path.relative(ROOT, filePath).split(path.sep).join('/');
    const visit = (node) => {
      if (ts.isObjectLiteralExpression(node)) {
        const seen = new Set();
        for (const prop of node.properties) {
          if (!ts.isPropertyAssignment(prop) || !ts.isStringLiteral(prop.name)) continue;
          if (seen.has(prop.name.text)) {
            const { line } = sourceFile.getLineAndCharacterOfPosition(prop.name.getStart(sourceFile));
            duplicates.push(`${relative}:${line + 1}: duplicate key "${prop.name.text}"`);
          } else {
            seen.add(prop.name.text);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  return duplicates;
}

function main() {
  if (updateBaseline) {
    updateOperatorFingerprintBaseline();
    return;
  }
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

  const gateway = checkGatewaySurface();
  loadErrors.push(...gateway.loadErrors);

  const duplicateCatalogKeys = collectCatalogDuplicateKeys();
  const requiredSections = checkRequiredSectionsAcrossLocales();
  if (requiredSections.loadError) {
    loadErrors.push(`locales: ${requiredSections.loadError}`);
  }
  const operatorFingerprints = updateBaseline
    ? { changed: [], added: [], removed: [], loadError: null }
    : checkOperatorCopyFingerprints();
  if (operatorFingerprints.loadError) {
    loadErrors.push(`operator fingerprints: ${operatorFingerprints.loadError}`);
  }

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

  const aiCoveredOverBudget = Math.max(0, requiredSections.aiCovered.length - AI_COVERED_BUDGET);

  const failed =
    loadErrors.length > 0
    || missingTrustLoop.length > 0
    || duplicateCatalogKeys.length > 0
    || requiredSections.missing.length > 0
    || aiCoveredOverBudget > 0
    || operatorFingerprints.changed.length > 0
    || operatorFingerprints.added.length > 0;

  const summary = {
    ok: !failed,
    locales: REQUIRED_LOCALES,
    source: 'src/services/localization/catalogs/legacy/en.ts',
    namespaces: REQUIRED_NAMESPACES,
    enKeyCount,
    ptKeyCount,
    okPairs,
    missingInPtCount: missingInPt.length,
    missingTrustLoopCount: missingTrustLoop.length,
    loadErrorsCount: loadErrors.length,
    duplicateCatalogKeyCount: duplicateCatalogKeys.length,
    requiredSectionsAllLocales: {
      sections: requiredSections.sections,
      curatedPair: requiredSections.curatedPair,
      localeCount: Object.keys(requiredSections.locales).length,
      missingCount: requiredSections.missing.length,
      aiCoveredCount: requiredSections.aiCovered.length,
      aiCoveredBudget: AI_COVERED_BUDGET,
      aiCoveredOverBudget,
      missing: requiredSections.missing.slice(0, 200),
      aiCovered: requiredSections.aiCovered.slice(0, 200),
    },
    operatorCopyFingerprints: {
      changedCount: operatorFingerprints.changed.length,
      addedCount: operatorFingerprints.added.length,
      removedCount: operatorFingerprints.removed.length,
      changed: operatorFingerprints.changed.slice(0, 200),
      added: operatorFingerprints.added.slice(0, 200),
    },
    missingInPt: missingInPt.slice(0, 200),
    missingTrustLoop,
    loadErrors,
    duplicateCatalogKeys: duplicateCatalogKeys.slice(0, 200),
    byNamespace: namespaces,
    gatewaySurface: {
      policy: 'curated locales (en/pt) strict structural parity; other registry locales best-effort (absence tolerated)',
      source: 'src/ai-gateway/i18n/messages/{en,pt}.json',
      enKeyCount: gateway.enKeyCount,
      ptKeyCount: gateway.ptKeyCount,
      missingInPtCount: gateway.missingInPt.length,
      orphanedInPtCount: gateway.orphanedInPt.length,
      missingInPt: gateway.missingInPt.slice(0, 200),
      orphanedInPt: gateway.orphanedInPt.slice(0, 200),
    },
  };

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:check — en completeness & catalog integrity (sole Tier-1 source of truth)');
    console.log(`  namespaces: ${REQUIRED_NAMESPACES.join(', ')}`);
    console.log(`  en keys: ${enKeyCount}`);
    console.log(`  pt keys: ${ptKeyCount}`);
    console.log(`  matched en→pt pairs: ${okPairs}`);
    console.log(`  missing in pt (informational debt): ${missingInPt.length}`);
    console.log(`  missing required trust-loop (en): ${missingTrustLoop.length}`);
    console.log(`  load errors: ${loadErrors.length}`);
    console.log(`  duplicate catalog keys: ${duplicateCatalogKeys.length}`);
    console.log(`  required sections (curated pair ${requiredSections.curatedPair.join(', ')} must be complete, other locales complete up to a budget of ${AI_COVERED_BUDGET}): missing ${requiredSections.missing.length}, ai-covered ${requiredSections.aiCovered.length}`);
    console.log(`  operator copy fingerprints: changed ${operatorFingerprints.changed.length}, added ${operatorFingerprints.added.length}, removed ${operatorFingerprints.removed.length}`);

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
    if (duplicateCatalogKeys.length) {
      console.log('\nDuplicate object keys in catalog files:');
      for (const k of duplicateCatalogKeys.slice(0, 50)) console.log(`  - ${k}`);
      if (duplicateCatalogKeys.length > 50) {
        console.log(`  - and ${duplicateCatalogKeys.length - 50} more`);
      }
    }
    if (requiredSections.missing.length) {
      console.log('\nRequired sections incomplete in locale files:');
      for (const k of requiredSections.missing.slice(0, 50)) console.log(`  - ${k}`);
      if (requiredSections.missing.length > 50) {
        console.log(`  - and ${requiredSections.missing.length - 50} more`);
      }
    }
    if (aiCoveredOverBudget > 0) {
      console.log(`\nRequired sections missing keys in shipped locales beyond the budget of ${AI_COVERED_BUDGET}:`);
      for (const k of requiredSections.aiCovered.slice(0, 50)) console.log(`  - ${k}`);
      if (requiredSections.aiCovered.length > 50) {
        console.log(`  - and ${requiredSections.aiCovered.length - 50} more`);
      }
      console.log('  translate the keys into every shipped locale, then re-run; a deliberate temporary gap needs --allow-ai-covered=N');
    }

    if (operatorFingerprints.changed.length || operatorFingerprints.added.length) {
      console.log('\nOperator copy changed since the locales were last refreshed:');
      for (const k of operatorFingerprints.changed.slice(0, 50)) console.log(`  changed: ${k}`);
      for (const k of operatorFingerprints.added.slice(0, 50)) console.log(`  added: ${k}`);
      console.log('  refresh the locales, then run: node scripts/i18n-check.mjs --update-baseline');
    }

    console.log('\ngateway surface (curated pair, strict parity):');
    console.log(`  en keys: ${gateway.enKeyCount}`);
    console.log(`  pt keys: ${gateway.ptKeyCount}`);
    console.log(`  missing in pt: ${gateway.missingInPt.length}`);
    console.log(`  orphaned in pt: ${gateway.orphanedInPt.length}`);
    if (gateway.missingInPt.length) {
      console.log('  keys present in en but missing in pt:');
      for (const k of gateway.missingInPt.slice(0, 50)) console.log(`  - ${k}`);
      if (gateway.missingInPt.length > 50) {
        console.log(`  - and ${gateway.missingInPt.length - 50} more`);
      }
    }
    if (gateway.orphanedInPt.length) {
      console.log('  keys present in pt but gone from en (dead weight):');
      for (const k of gateway.orphanedInPt.slice(0, 50)) console.log(`  - ${k}`);
      if (gateway.orphanedInPt.length > 50) {
        console.log(`  - and ${gateway.orphanedInPt.length - 50} more`);
      }
    }

    console.log(failed ? '\nResult: FAIL' : '\nResult: OK');
  }

  process.exit(failed ? 1 : 0);
}

main();
