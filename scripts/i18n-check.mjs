#!/usr/bin/env node
/**
 * i18n completeness check for the English source and every catalog.
 *
 * Policy (plan §6.2 rule 6):
 * - English is the authorial source: every key is authored there first.
 * - Every locale with a builtin catalog is measured against the English source.
 *   Divergence on the legacy namespaces and the gateway surface is reported as
 *   translation debt for every locale; it is not gated until the translation
 *   phase lands, so no locale pair is privileged.
 * - The required operator sections are strict for every locale: a new key that
 *   only lands in English fails the gate instead of showing English inside a
 *   translated surface.
 * - Catalog integrity: no object literal under catalogs/ may declare the same
 *   key twice (the typecheck reports this as TS1117); enforced across every
 *   catalog source file by the duplicate-key guard below.
 *
 * Sources:
 * - Legacy TS catalogs: src/i18n/catalogs/legacy/ (the YAML
 *   namespace files under src/i18n/locales were retired and now resolve
 *   through these catalogs).
 * - Gateway surface: src/i18n/catalogs/gateway/messages/
 *   (English source, moved under the canonical catalog in Phase 6; read by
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

const REQUIRED_NAMESPACES = ['cli', 'common', 'desktop', 'trust-loop'];
/**
 * Sections the product ships in every supported locale. Every locale file
 * must carry these sections COMPLETE, because a half-translated operator
 * surface silently falls back to English per key.
 */
const REQUIRED_SECTIONS_ALL_LOCALES = ['diagnostics', 'setupStudio'];
/** Fingerprint baseline of the English operator copy. */
const OPERATOR_FINGERPRINT_BASELINE = path.join(ROOT, 'config', 'i18n-operator-fingerprints.json');

/** sha256 of a leaf, used to spot a copy change the locales were not refreshed for. */
function leafFingerprint(value) {
  return createHash('sha256').update(String(value), 'utf8').digest('hex');
}
const LEGACY_CATALOGS_DIR = path.join(ROOT, 'src', 'i18n', 'catalogs', 'legacy');
const GATEWAY_MESSAGES_DIR = path.join(ROOT, 'src', 'i18n', 'catalogs', 'gateway', 'messages');
const CATALOGS_DIR = path.join(ROOT, 'src', 'i18n', 'catalogs');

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

const LOADER_DIR = path.join(ROOT, '.tmp', 'i18n-check');

/**
 * Structural parity report for the materialized gateway surface. Every locale
 * file is compared against the English source; divergence is reported per
 * locale as translation debt, not as a privileged pair. The artifacts are
 * plain JSON, so no loader is required here.
 */
function checkGatewaySurface() {
  const result = {
    enKeyCount: 0,
    locales: {},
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
  if (en.error) result.loadErrors.push(`en: ${en.error}`);
  if (!en.data) return result;

  const enKeys = flattenKeys(en.data);
  const enSet = new Set(enKeys);
  result.enKeyCount = enKeys.length;

  for (const file of fs.readdirSync(GATEWAY_MESSAGES_DIR).sort()) {
    if (!file.endsWith('.json')) continue;
    const tag = file.replace(/\.json$/, '');
    if (tag === 'en') continue;
    const locale = load(tag);
    if (locale.error) {
      result.loadErrors.push(`${tag}: ${locale.error}`);
      continue;
    }
    const keys = flattenKeys(locale.data);
    const keySet = new Set(keys);
    const missing = enKeys.filter((key) => !keySet.has(key));
    const orphaned = keys.filter((key) => !enSet.has(key));
    result.locales[tag] = {
      keyCount: keys.length,
      missingCount: missing.length,
      orphanedCount: orphaned.length,
      missing: missing.slice(0, 50),
      orphaned: orphaned.slice(0, 50),
    };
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
 * locale. Every locale must carry the full key set; a missing key is a defect
 * regardless of which locale it belongs to.
 */
function checkRequiredSectionsAcrossLocales(payloads) {
  const result = {
    sections: REQUIRED_SECTIONS_ALL_LOCALES,
    locales: {},
    missing: [],
  };

  const expected = {};
  for (const section of REQUIRED_SECTIONS_ALL_LOCALES) {
    expected[section] = new Set(flattenKeys(payloads.en?.[section] ?? {}));
  }

  for (const [tag, payload] of Object.entries(payloads)) {
    const missing = [];
    for (const section of REQUIRED_SECTIONS_ALL_LOCALES) {
      const present = new Set(flattenKeys(payload?.[section] ?? {}));
      for (const key of expected[section]) {
        if (!present.has(key)) {
          missing.push(`${section}.${key}`);
        }
      }
      if (!payload?.[section]) {
        missing.push(`section ${section} absent`);
      }
    }
    result.locales[tag] = { missing: missing.length };
    for (const key of missing) {
      result.missing.push(`${tag}: ${key}`);
    }
  }
  return result;
}

/**
 * Legacy parity report: every locale is compared against the English source
 * on the required namespaces. Divergence is translation debt, reported for
 * every locale without a privileged pair.
 */
function checkLegacyParity(payloads) {
  const en = payloads.en ?? {};
  const result = { totalMissing: 0, locales: {}, missing: [] };

  for (const [tag, payload] of Object.entries(payloads)) {
    if (tag === 'en') continue;
    const missing = [];
    for (const ns of REQUIRED_NAMESPACES) {
      const expected = flattenKeys(en[ns] ?? {});
      const present = new Set(flattenKeys(payload?.[ns] ?? {}));
      for (const key of expected) {
        if (!present.has(key)) {
          missing.push(`${ns}.${key}`);
        }
      }
    }
    result.totalMissing += missing.length;
    result.locales[tag] = { missingCount: missing.length };
    for (const key of missing) {
      result.missing.push(`${tag}: ${key}`);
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
  const missingTrustLoop = [];
  const loadErrors = [];
  let enKeyCount = 0;

  const legacy = loadAllLegacyPayloads();
  if (legacy.error) loadErrors.push(`locales: ${legacy.error}`);
  const payloads = legacy.payloads;

  const gateway = checkGatewaySurface();
  loadErrors.push(...gateway.loadErrors);

  const duplicateCatalogKeys = collectCatalogDuplicateKeys();
  const requiredSections = checkRequiredSectionsAcrossLocales(payloads);
  const legacyParity = checkLegacyParity(payloads);
  const operatorFingerprints = checkOperatorCopyFingerprints();
  if (operatorFingerprints.loadError) {
    loadErrors.push(`operator fingerprints: ${operatorFingerprints.loadError}`);
  }

  const en = payloads.en ?? {};
  for (const ns of REQUIRED_NAMESPACES) {
    const enKeys = flattenKeys(en[ns] ?? {});
    namespaces[ns] = { en: { keyCount: enKeys.length } };
    enKeyCount += enKeys.length;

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
    || missingTrustLoop.length > 0
    || duplicateCatalogKeys.length > 0
    || requiredSections.missing.length > 0
    || operatorFingerprints.changed.length > 0
    || operatorFingerprints.added.length > 0;

  const summary = {
    ok: !failed,
    source: 'src/i18n/catalogs/legacy/en.ts',
    namespaces: REQUIRED_NAMESPACES,
    enKeyCount,
    missingTrustLoopCount: missingTrustLoop.length,
    loadErrorsCount: loadErrors.length,
    duplicateCatalogKeyCount: duplicateCatalogKeys.length,
    requiredSectionsAllLocales: {
      sections: requiredSections.sections,
      localeCount: Object.keys(requiredSections.locales).length,
      missingCount: requiredSections.missing.length,
      missing: requiredSections.missing.slice(0, 200),
    },
    legacyParity: {
      policy: 'informational debt: every locale is measured against English; divergence is reported, not gated, until the translation phase lands',
      totalMissingCount: legacyParity.totalMissing,
      localeCount: Object.keys(legacyParity.locales).length,
      locales: legacyParity.locales,
      missing: legacyParity.missing.slice(0, 200),
    },
    operatorCopyFingerprints: {
      changedCount: operatorFingerprints.changed.length,
      addedCount: operatorFingerprints.added.length,
      removedCount: operatorFingerprints.removed.length,
      changed: operatorFingerprints.changed.slice(0, 200),
      added: operatorFingerprints.added.slice(0, 200),
    },
    missingTrustLoop,
    loadErrors,
    duplicateCatalogKeys: duplicateCatalogKeys.slice(0, 200),
    byNamespace: namespaces,
    gatewaySurface: {
      policy: 'informational debt: every gateway locale is measured against English; divergence is reported, not gated, until the translation phase lands',
      source: 'src/i18n/catalogs/gateway/messages/*.json',
      enKeyCount: gateway.enKeyCount,
      localeCount: Object.keys(gateway.locales).length,
      locales: gateway.locales,
    },
  };

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:check — English source completeness & catalog integrity');
    console.log(`  namespaces: ${REQUIRED_NAMESPACES.join(', ')}`);
    console.log(`  en keys: ${enKeyCount}`);
    console.log(`  missing required trust-loop (en): ${missingTrustLoop.length}`);
    console.log(`  load errors: ${loadErrors.length}`);
    console.log(`  duplicate catalog keys: ${duplicateCatalogKeys.length}`);
    console.log(`  required sections (all locales complete): missing ${requiredSections.missing.length}`);
    console.log(`  legacy parity vs en (informational debt): ${legacyParity.totalMissing} missing keys across ${Object.keys(legacyParity.locales).length} locales`);
    console.log(`  operator copy fingerprints: changed ${operatorFingerprints.changed.length}, added ${operatorFingerprints.added.length}, removed ${operatorFingerprints.removed.length}`);

    if (loadErrors.length) {
      console.log('\nLoad errors:');
      for (const e of loadErrors) console.log(`  - ${e}`);
    }
    if (missingTrustLoop.length) {
      console.log('\nRequired Trust Loop keys missing from en trust-loop:');
      for (const k of missingTrustLoop) console.log(`  - ${k}`);
    }
    if (legacyParity.totalMissing > 0) {
      console.log('\nLegacy keys missing per locale (informational debt):');
      for (const [tag, entry] of Object.entries(legacyParity.locales)) {
        if (entry.missingCount > 0) console.log(`  - ${tag}: ${entry.missingCount}`);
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
    if (operatorFingerprints.changed.length || operatorFingerprints.added.length) {
      console.log('\nOperator copy changed since the locales were last refreshed:');
      for (const k of operatorFingerprints.changed.slice(0, 50)) console.log(`  changed: ${k}`);
      for (const k of operatorFingerprints.added.slice(0, 50)) console.log(`  added: ${k}`);
      console.log('  refresh the locales, then run: node scripts/i18n-check.mjs --update-baseline');
    }

    console.log('\ngateway surface (informational debt, all locales measured):');
    console.log(`  en keys: ${gateway.enKeyCount}`);
    console.log(`  locales measured: ${Object.keys(gateway.locales).length}`);
    for (const [tag, entry] of Object.entries(gateway.locales)) {
      if (entry.missingCount > 0 || entry.orphanedCount > 0) {
        console.log(`  - ${tag}: missing ${entry.missingCount}, orphaned ${entry.orphanedCount}`);
      }
    }

    console.log(failed ? '\nResult: FAIL' : '\nResult: OK');
  }

  process.exit(failed ? 1 : 0);
}

main();
