#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeInventory, buildMetrics, collectInventory } from './i18n-inventory.mjs';

/**
 * i18n CI Ratchet
 *
 * Freezes the locale-debt counters reported by the i18n inventory plus a
 * repository-wide sweep for locale data files and hardcoded locale tags.
 * The ratchet is monotonic: every ceiling may only decrease.
 *
 * Invariant:
 * "One registry declares the languages; one canonical catalog owns the text.
 *  Surface adapters may detect the locale their own way, but must not
 *  re-declare the list, hardcode locale tags, nor author locale data files
 *  outside the canonical catalog."
 *
 * Counters:
 *  - registryLocales, registryDuplicateBaseGroups, localeInventories,
 *    parallelCatalogFiles, undeclaredBaseLanguages, rtlGaps: computed by
 *    scripts/i18n-inventory.mjs (single owner of the audit data).
 *  - localeDataFiles: locale-named data files in any locale-shaped directory
 *    outside the canonical catalog and the generated gateway artifacts.
 *  - hardcodedLocaleTags: code files outside the allowlist containing quoted
 *    locale tags whose base belongs to the registry but whose full tag does
 *    not (e.g. 'en-US' while the registry declares 'en'). The variant subtag
 *    must be region-shaped (two letters or three digits) or a known script
 *    subtag, so compound tokens like CSS classes ('bg-primary') do not count.
 *
 * Usage:
 *   node scripts/i18n-ratchet.mjs                    # verify against ceilings
 *   node scripts/i18n-ratchet.mjs --update-baseline   # lower ceilings to the current counts (never raise)
 *   node scripts/i18n-ratchet.mjs --json              # machine output
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configPath = path.join(repoRoot, 'config', 'i18n-ratchet.json');
const updateBaseline = process.argv.includes('--update-baseline');
const jsonOutput = process.argv.includes('--json');

const CODE_EXTENSIONS = /\.(ts|tsx|js|mjs|cjs)$/;
const DATA_EXTENSIONS = /\.(ts|tsx|js|mjs|cjs|json)$/;
const LOCALE_FILE_NAME_PATTERN = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i;
const QUOTED_LOCALE_TAG_PATTERN = /(['"`])([a-z]{2,3}-[A-Za-z][A-Za-z0-9]{1,7})\1/g;
const DEFAULT_SCRIPT_SUBTAGS = ['arab', 'cyrl', 'deva', 'grek', 'hans', 'hant', 'hebr', 'jpan', 'kore', 'latn', 'thaa'];

function isLocaleVariantShape(variant, scriptSubtags) {
  if (/^[A-Za-z]{2}$/.test(variant)) {
    return true;
  }
  if (/^[0-9]{3}$/.test(variant)) {
    return true;
  }
  return scriptSubtags.has(variant.toLowerCase());
}

const DISPLAY_ORDER = [
  'registryLocales',
  'registryDuplicateBaseGroups',
  'localeInventories',
  'parallelCatalogFiles',
  'localeDataFiles',
  'hardcodedLocaleTags',
  'undeclaredBaseLanguages',
  'rtlGaps',
];

const CORRECTION_HINTS = {
  registryLocales:
    'Registry changes are reviewed by design: add or remove the language in src/i18n/localization/localeContracts.ts and adjust this ceiling by hand in the same reviewed change.',
  registryDuplicateBaseGroups:
    'Two tags share one base language in the registry. Keep a single canonical tag per base language (aliases are resolved at lookup time, not stored as separate locales).',
  localeInventories:
    'A new source re-declares the language list. Import SUPPORTED_LOCALES from src/i18n/localization/localeContracts.ts instead.',
  parallelCatalogFiles:
    'A known parallel catalog grew. Author catalog text in src/i18n/catalogs and regenerate surface artifacts from it.',
  localeDataFiles:
    'New locale data files appeared outside the canonical catalog. Move the text into src/i18n/catalogs (or declare the surface artifact path in canonicalDataPaths through a reviewed change).',
  hardcodedLocaleTags:
    "Code hardcodes a locale tag the registry does not declare. Import tags from src/i18n/localization/localeContracts.ts, or declare the tag in the registry first (or map it through the service's normalizeLocaleTag).",
  undeclaredBaseLanguages:
    'A language exists in catalogs but not in the registry. Add the locale to src/i18n/localization/localeContracts.ts or remove the stray catalog entry.',
  rtlGaps:
    'RTL declaration and catalog coverage disagree. Align RTL_LOCALES with the catalog contents in the registry.',
};

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function loadConfig() {
  if (!fs.existsSync(configPath)) {
    console.error(`Missing i18n ratchet configuration at: ${toPosix(path.relative(repoRoot, configPath))}`);
    console.error('Provide the static fields (model it on config/agnostic-ratchet.json) and run: node scripts/i18n-ratchet.mjs --update-baseline');
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

function walkFiles(dir, ignoredNames, results) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    console.error(`[i18n-ratchet] unreadable directory: ${toPosix(dir)} (${error.message})`);
    return;
  }
  for (const entry of entries) {
    if (ignoredNames.has(entry.name)) {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, ignoredNames, results);
    } else if (entry.isFile()) {
      if (entry.name.includes('.test.') || entry.name.includes('.spec.') || entry.name.includes('.mock.')) {
        continue;
      }
      if (CODE_EXTENSIONS.test(entry.name)) {
        results.codeFiles.push(fullPath);
      } else if (DATA_EXTENSIONS.test(entry.name)) {
        results.jsonFiles.push(fullPath);
      }
    }
  }
}

function isUnderPrefixes(relPath, prefixes) {
  return (prefixes ?? []).some((prefix) => relPath.startsWith(prefix));
}

/**
 * Whether a file is covered by a declared exemption.
 *
 * An exemption carries the reason it exists, so every exception is auditable
 * instead of hiding behind a file name. Two kinds of file are exempted:
 * a surface that owns a catalogue of its own, and an adapter that speaks the
 * language vocabulary of a third-party service.
 */
function isExempt(relPath, config) {
  return findExemption(relPath, config) !== null;
}

/** The exemption that covers a file, with the reason it was declared. */
function findExemption(relPath, config) {
  const exemptions = config.exemptions ?? {};
  for (const [prefix, declaration] of Object.entries(exemptions)) {
    if (!relPath.startsWith(prefix)) continue;
    return { prefix, reason: typeof declaration === 'string' ? declaration : declaration?.reason ?? '' };
  }
  return null;
}

function collectLocaleDataFiles(results, config) {
  const dataDirNames = new Set(config.localeDataDirNames ?? []);
  const infraBasenames = new Set((config.localeInfraBasenames ?? []).map((name) => name.toLowerCase()));
  const canonical = config.canonicalDataPaths ?? [];
  const ignoredPrefixes = config.ignoredPathPrefixes ?? [];
  const files = [];
  for (const absPath of [...results.codeFiles, ...results.jsonFiles]) {
    const relPath = toPosix(path.relative(repoRoot, absPath));
    if (isUnderPrefixes(relPath, canonical)) {
      continue;
    }
    if (isUnderPrefixes(relPath, ignoredPrefixes)) {
      continue;
    }
    if (isExempt(relPath, config)) {
      continue;
    }
    const segments = relPath.split('/');
    const base = segments[segments.length - 1].replace(/\.(ts|tsx|js|mjs|cjs|json)$/, '');
    const dirName = segments[segments.length - 2];
    if (!dirName || !dataDirNames.has(dirName.toLowerCase())) {
      continue;
    }
    if (infraBasenames.has(base.toLowerCase())) {
      continue;
    }
    if (!LOCALE_FILE_NAME_PATTERN.test(base)) {
      continue;
    }
    files.push(relPath);
  }
  return files.sort();
}

function collectHardcodedLocaleTags(results, config, inventory) {
  const registryLocales = new Set(inventory.canonical.locales.map((tag) => tag.toLowerCase()));
  const registryBases = new Set(inventory.canonical.locales.map((tag) => tag.toLowerCase().split('-')[0]));
  const noiseBases = new Set(config.noiseBaseCodes ?? []);
  const allowlist = config.allowlistPaths ?? [];
  const ignoredPrefixes = config.ignoredPathPrefixes ?? [];
  const scriptSubtags = new Set(config.scriptSubtags ?? DEFAULT_SCRIPT_SUBTAGS);
  const violations = [];
  for (const absPath of results.codeFiles) {
    const relPath = toPosix(path.relative(repoRoot, absPath));
    if (isUnderPrefixes(relPath, allowlist)) {
      continue;
    }
    if (isUnderPrefixes(relPath, ignoredPrefixes)) {
      continue;
    }
    if (isExempt(relPath, config)) {
      continue;
    }
    let content;
    try {
      content = fs.readFileSync(absPath, 'utf8');
    } catch (error) {
      console.error(`[i18n-ratchet] unreadable file: ${relPath} (${error.message})`);
      continue;
    }
    const tags = new Set();
    QUOTED_LOCALE_TAG_PATTERN.lastIndex = 0;
    let match = QUOTED_LOCALE_TAG_PATTERN.exec(content);
    while (match) {
      const tag = match[2];
      const [base, variant] = tag.split('-');
      if (
        registryBases.has(base) &&
        !noiseBases.has(base) &&
        !registryLocales.has(tag.toLowerCase()) &&
        isLocaleVariantShape(variant, scriptSubtags)
      ) {
        tags.add(tag);
      }
      match = QUOTED_LOCALE_TAG_PATTERN.exec(content);
    }
    if (tags.size > 0) {
      violations.push({ file: relPath, tags: [...tags].sort() });
    }
  }
  return violations.sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Whether a file is the compiled twin of a source file beside it.
 *
 * The repository compiles TypeScript in place, so a `.js` file with a `.ts`
 * sibling is the build output of that sibling. Counting both would count the
 * same debt twice, and the build output is not source anyone edits.
 */
function isCompiledTwin(absPath) {
  if (!absPath.endsWith('.js') && !absPath.endsWith('.mjs') && !absPath.endsWith('.cjs')) {
    return false;
  }
  const stem = absPath.slice(0, absPath.lastIndexOf('.'));
  return (
    fs.existsSync(`${stem}.ts`) ||
    fs.existsSync(`${stem}.tsx`) ||
    fs.existsSync(`${stem}.mts`) ||
    fs.existsSync(`${stem}.cts`)
  );
}

function computeCurrentCounts(config) {
  const inventory = collectInventory();
  const analysis = analyzeInventory(inventory);
  const metrics = { ...buildMetrics(inventory, analysis) };

  const results = { codeFiles: [], jsonFiles: [] };
  walkFiles(repoRoot, new Set(config.ignoredPaths ?? []), results);
  results.codeFiles = results.codeFiles.filter((file) => !isCompiledTwin(file));

  const localeDataFiles = collectLocaleDataFiles(results, config);
  const hardcodedLocaleTags = collectHardcodedLocaleTags(results, config, inventory);
  metrics.localeDataFiles = localeDataFiles.length;
  metrics.hardcodedLocaleTags = hardcodedLocaleTags.length;

  return { metrics, localeDataFiles, hardcodedLocaleTags };
}

function run() {
  const config = loadConfig();
  const { metrics, localeDataFiles, hardcodedLocaleTags } = computeCurrentCounts(config);

  const missingCeilings = DISPLAY_ORDER.filter((name) => !Object.prototype.hasOwnProperty.call(config.ceilings, name));
  if (missingCeilings.length > 0 && !updateBaseline) {
    const knownCeilings = DISPLAY_ORDER.filter((name) => Object.prototype.hasOwnProperty.call(config.ceilings, name));
    for (const name of knownCeilings) {
      if (metrics[name] > config.ceilings[name]) {
        console.error(`[i18n-ratchet] counter '${name}' is above its ceiling before the missing ceilings were added: ${metrics[name]} > ${config.ceilings[name]}`);
        process.exit(1);
      }
    }
    console.error(`[i18n-ratchet] configuration is missing ceilings for: ${missingCeilings.join(', ')}`);
    console.error('Run: node scripts/i18n-ratchet.mjs --update-baseline');
    process.exit(1);
  }

  if (updateBaseline) {
    const raised = DISPLAY_ORDER.filter(
      (name) =>
        Object.prototype.hasOwnProperty.call(config.ceilings, name) &&
        Number.isFinite(config.ceilings[name]) &&
        metrics[name] > config.ceilings[name],
    );
    if (raised.length > 0) {
      console.error('[i18n-ratchet] REFUSING baseline update: the ratchet is monotonic (ceilings only decrease).');
      for (const name of raised) {
        console.error(`  - ${name}: current ceiling ${config.ceilings[name]} -> proposed ${metrics[name]} (+${metrics[name] - config.ceilings[name]})`);
      }
      console.error('Drain the drift under the ceiling (import from the registry, author text in the canonical catalog), then run --update-baseline again.');
      process.exit(1);
    }

    const ceilings = {};
    for (const name of DISPLAY_ORDER) {
      ceilings[name] = metrics[name];
    }
    const updatedConfig = { ...config, ceilings, updatedAt: new Date().toISOString() };
    fs.writeFileSync(configPath, `${JSON.stringify(updatedConfig, null, 2)}\n`, 'utf8');
    console.log(`[i18n-ratchet] baseline recorded at: ${toPosix(path.relative(repoRoot, configPath))}`);
    for (const name of DISPLAY_ORDER) {
      console.log(`  - ${name}: ${ceilings[name]}`);
    }
    process.exit(0);
  }

  const failures = [];
  const improvements = [];
  for (const name of DISPLAY_ORDER) {
    const ceiling = config.ceilings[name];
    const current = metrics[name];
    if (current > ceiling) {
      failures.push({ name, current, ceiling, overflow: current - ceiling });
    } else if (current < ceiling) {
      improvements.push({ name, ceiling, current, reduction: ceiling - current });
    }
  }

  if (jsonOutput) {
    console.log(
      JSON.stringify(
        {
          passed: failures.length === 0,
          metrics,
          ceilings: config.ceilings,
          failures,
          improvements,
          exemptions: config.exemptions ?? {},
          details: { localeDataFiles, hardcodedLocaleTags },
        },
        null,
        2,
      ),
    );
    process.exit(failures.length === 0 ? 0 : 1);
  }

  console.log('\n======================================================');
  console.log('          ZAVORTH I18N CI RATCHET');
  console.log('======================================================\n');
  console.log('Current status:');
  for (const name of DISPLAY_ORDER) {
    const icon = metrics[name] > config.ceilings[name] ? 'FAIL' : metrics[name] < config.ceilings[name] ? 'DOWN' : 'OK';
    console.log(`  [${icon}] ${name.padEnd(28)}: ${metrics[name]} / ceiling ${config.ceilings[name]}`);
  }

  if (improvements.length > 0) {
    console.log('\nRatchet improvement detected. The following counters decreased:');
    for (const improvement of improvements) {
      console.log(`  - ${improvement.name}: ${improvement.ceiling} -> ${improvement.current} (reduced by ${improvement.reduction})`);
    }
    console.log('Run "node scripts/i18n-ratchet.mjs --update-baseline" to lock in the new lower ceiling.\n');
  }

  if (failures.length > 0) {
    console.error('\n[i18n-ratchet] CI FAILURE: locale-debt ceiling exceeded.');
    console.error(`Design invariant: "${config.intent}"\n`);
    for (const failure of failures) {
      console.error(`Counter '${failure.name}' exceeded ceiling: current ${failure.current} > allowed ${failure.ceiling} (+${failure.overflow})`);
      console.error(`Fix: ${CORRECTION_HINTS[failure.name] ?? 'Align the surface with the unified locale registry and canonical catalog.'}`);
      const samples = (failure.name === 'localeDataFiles' ? localeDataFiles : failure.name === 'hardcodedLocaleTags' ? hardcodedLocaleTags.map((v) => `${v.file} (${v.tags.join(', ')})`) : []).slice(0, 10);
      for (const sample of samples) {
        console.error(`  - ${sample}`);
      }
      console.error('');
    }
    process.exit(1);
  }

  console.log('\n[i18n-ratchet] PASS: every locale-debt counter is within its ceiling.');
  const exemptions = Object.entries(config.exemptions ?? {});
  if (exemptions.length > 0) {
    console.log(`\nDeclared exemptions (${exemptions.length}):`);
    for (const [prefix, declaration] of exemptions) {
      const reason = typeof declaration === 'string' ? declaration : declaration?.reason ?? '';
      console.log(`  - ${prefix}: ${reason}`);
    }
  }
  console.log('');
  process.exit(0);
}

run();
