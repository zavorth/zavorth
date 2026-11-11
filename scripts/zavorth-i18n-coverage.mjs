#!/usr/bin/env node
/**
 * @file scripts/zavorth-i18n-coverage.mjs
 *
 * Localization Integrity Gate.
 *
 * The product ships one catalogue per locale. English is the source of truth
 * and every other locale is allowed to be incomplete, because a missing
 * translation must never block a release — but the gap has to be *measured*,
 * never hidden.
 *
 * The gate proves four things:
 *   1. every key a locale declares exists in the English catalogue;
 *   2. every locale the product ships has a catalogue;
 *   3. the translation coverage never shrinks;
 *   4. the code is English-first: no Portuguese copy outside the catalogues.
 *
 * Exit codes:
 *   0 = the catalogues are consistent and the coverage holds
 *   1 = a catalogue is wrong, a locale is missing, the coverage shrank, or
 *       non-English copy reached the code
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configPath = path.join(repoRoot, 'config', 'zavorth-i18n.json');
const updateBaseline = process.argv.includes('--update-baseline');
const jsonOutput = process.argv.includes('--json');

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function loadConfig() {
  if (!fs.existsSync(configPath)) {
    console.error(`Missing localization configuration at: ${toPosix(path.relative(repoRoot, configPath))}`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

function read(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

/** The keys a catalogue declares, in declaration order. */
function catalogueKeys(content) {
  const keys = [];
  for (const match of content.matchAll(/^\s*'([^']+)'\s*:/gm)) {
    keys.push(match[1]);
  }
  return keys;
}

function walk(dir, extensions, ignoredDirectories) {
  const files = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return files;
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (ignoredDirectories.has(entry.name)) continue;
      files.push(...walk(full, extensions, ignoredDirectories));
      continue;
    }
    if (!entry.isFile()) continue;
    if (!extensions.some((extension) => entry.name.endsWith(extension))) continue;
    files.push(full);
  }

  return files;
}

function run() {
  const config = loadConfig();
  const failures = [];

  // 1. The English catalogue is the source of truth.
  const catalogue = new Set(catalogueKeys(read(config.catalogue)));
  if (catalogue.size === 0) {
    console.error(`[i18n] The English catalogue at ${config.catalogue} declares no key.`);
    process.exit(1);
  }

  // 2. Every locale the product ships needs a catalogue.
  const localeRegistry = read(config.localeRegistry);
  const declaredLocales = [];
  const localeBlock = localeRegistry.match(/ZAVORTH_LOCALES\s*=\s*\[([\s\S]*?)\]\s*as const/);
  if (!localeBlock) {
    console.error('[i18n] Could not read the locale registry.');
    process.exit(1);
  }
  for (const match of localeBlock[1].matchAll(/'([^']+)'/g)) {
    declaredLocales.push(match[1]);
  }

  const dictionariesDirectory = path.join(repoRoot, config.dictionariesDir);
  const dictionaryFiles = fs
    .readdirSync(dictionariesDirectory)
    .filter((name) => name.endsWith('.ts') && name !== 'index.ts')
    .map((name) => path.join(config.dictionariesDir, name));

  const localesWithCatalogue = new Set();
  let totalTranslations = 0;

  for (const file of dictionaryFiles) {
    const content = read(file);
    const keys = catalogueKeys(content);
    const locale = path.basename(file, '.ts');
    localesWithCatalogue.add(locale);

    for (const key of keys) {
      if (!catalogue.has(key)) {
        failures.push({
          kind: 'unknown-key',
          file: file,
          detail: `'${key}' is not declared in the English catalogue`,
        });
      }
    }

    totalTranslations += keys.length;
  }

  for (const locale of declaredLocales) {
    if (!localesWithCatalogue.has(locale)) {
      failures.push({
        kind: 'missing-catalogue',
        detail: `the product ships '${locale}' but there is no catalogue for it`,
      });
    }
  }

  for (const file of dictionaryFiles) {
    const locale = path.basename(file, '.ts');
    if (!declaredLocales.includes(locale)) {
      failures.push({
        kind: 'unknown-locale',
        file: file,
        detail: `'${locale}' has a catalogue but the product does not ship it`,
      });
    }
  }

  // 3. The coverage never shrinks.
  const baselinePath = path.join(repoRoot, config.baseline);
  const baseline = fs.existsSync(baselinePath) ? JSON.parse(fs.readFileSync(baselinePath, 'utf8')) : {};

  const translatedLocales = dictionaryFiles.filter((file) => {
    const locale = path.basename(file, '.ts');
    return locale !== 'en' && catalogueKeys(read(file)).length === catalogue.size;
  }).length;

  const measurement = {
    catalogueKeys: catalogue.size,
    locales: declaredLocales.length,
    translatedLocales,
    totalTranslations,
  };

  if (updateBaseline) {
    fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
    fs.writeFileSync(baselinePath, `${JSON.stringify(measurement, null, 2)}\n`, 'utf8');
    console.log(`[i18n] Baseline written at ${toPosix(path.relative(repoRoot, baselinePath))}`);
    process.exit(0);
  }

  for (const [metric, value] of Object.entries(measurement)) {
    const recorded = baseline[metric];
    if (typeof recorded === 'number' && value < recorded) {
      failures.push({
        kind: 'coverage-shrank',
        detail: `${metric} fell from ${recorded} to ${value}; the coverage ratchet never goes back`,
      });
    }
  }

  // 4. The code is English-first.
  const markerPattern = new RegExp(`\\b(${config.portugueseMarkers.join('|')})\\b`, 'i');
  const ignoredDirectories = new Set(['node_modules', 'dist', 'dist-electron', 'build', 'coverage']);

  for (const surface of config.codeSurfaces) {
    const absolute = path.join(repoRoot, surface);
    if (!fs.existsSync(absolute)) continue;

    for (const file of walk(absolute, ['.ts', '.tsx'], ignoredDirectories)) {
      const relative = toPosix(path.relative(repoRoot, file));
      if (config.catalogueExemptions.some((exemption) => relative.includes(exemption))) continue;

      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, index) => {
        if (markerPattern.test(line)) {
          failures.push({
            kind: 'non-english-copy',
            file: relative,
            line: index + 1,
            detail: line.trim().slice(0, 120),
          });
        }
      });
    }
  }

  if (jsonOutput) {
    console.log(JSON.stringify({ passed: failures.length === 0, measurement, failures }, null, 2));
    process.exit(failures.length === 0 ? 0 : 1);
  }

  console.log('\n======================================================');
  console.log('   ZAVORTH ARCHITECTURAL CI LOCALIZATION GATE');
  console.log('======================================================\n');

  console.log(`Catalogue keys:        ${measurement.catalogueKeys}`);
  console.log(`Locales shipped:       ${measurement.locales}`);
  console.log(`Locales fully covered: ${measurement.translatedLocales}`);
  console.log(`Translated messages:   ${measurement.totalTranslations}`);
  console.log('');

  if (failures.length > 0) {
    console.error('[i18n] CI FAILURE:\n');
    for (const failure of failures) {
      const where = failure.file ? `${failure.file}${failure.line ? `:${failure.line}` : ''}` : 'config';
      console.error(`  - [${failure.kind}] ${where}: ${failure.detail}`);
    }
    console.error('');
    process.exit(1);
  }

  console.log('[i18n] PASS: the catalogues are consistent and the coverage holds.\n');
  process.exit(0);
}

run();
