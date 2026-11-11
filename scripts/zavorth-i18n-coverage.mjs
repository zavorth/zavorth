#!/usr/bin/env node
/**
 * @file scripts/zavorth-i18n-coverage.mjs
 *
 * Localization Integrity Gate.
 *
 * The product ships one catalogue per locale. English is the source of truth
 * and every other locale may be incomplete, because a missing translation
 * must never block a release — but the gap has to be *measured*, never
 * hidden.
 *
 * The gate proves six things:
 *   1. every key a locale declares exists in the English catalogue;
 *   2. every locale the product ships has a catalogue;
 *   3. the translation coverage never shrinks;
 *   4. the code is English-first: no Portuguese copy outside the catalogues;
 *   5. no string that belongs to the catalogue is still hardcoded in the
 *      code — every catalogue value has to be routed through the translator;
 *   6. no catalogue key is dead — every key is used by the code.
 *
 * The count of literals that are *not* catalogue values is reported and
 * ratcheted: it is the visible measure of the copy that is still not
 * translatable, and it may never grow.
 *
 * Exit codes:
 *   0 = the catalogues are consistent and the coverage holds
 *   1 = a catalogue is wrong, a locale is missing, the coverage shrank, a
 *       string was not routed, or non-English copy reached the code
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configPath = path.join(repoRoot, 'config', 'zavorth-i18n.json');
const updateBaseline = process.argv.includes('--update-baseline');
const jsonOutput = process.argv.includes('--json');

const require = createRequire(path.join(repoRoot, 'package.json'));
const ts = require('typescript');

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

/** Every key and value the English catalogue declares. */
function readCatalogue() {
  const file = path.join(repoRoot, 'packages/zavorth-ui/src/i18n/catalog.ts');
  const content = fs.readFileSync(file, 'utf8');
  const entries = new Map();
  const pattern = /^\s*'([^']+)'\s*:\s*'((?:[^'\\]|\\.)*)'/gm;
  let match = pattern.exec(content);
  while (match) {
    entries.set(match[1], match[2].replace(/\\'/g, "'"));
    match = pattern.exec(content);
  }
  return entries;
}

/** Every key a locale declares. */
function readLocaleKeys(file) {
  const content = fs.readFileSync(file, 'utf8');
  const keys = [];
  const pattern = /^\s*'([^']+)'\s*:/gm;
  let match = pattern.exec(content);
  while (match) {
    keys.push(match[1]);
    match = pattern.exec(content);
  }
  return keys;
}

function walk(dir, extensions) {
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
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      files.push(...walk(full, extensions));
      continue;
    }
    if (!extensions.some((extension) => entry.name.endsWith(extension))) continue;
    if (/\.(test|spec|mock)\./.test(entry.name)) continue;
    files.push(full);
  }
  return files;
}

/**
 * Reads every user-facing literal of the surfaces.
 *
 * The read is done on the syntax tree, so a word in a comment or in a class
 * name is never mistaken for copy. A literal is copy when it is a JSX text,
 * a copy-bearing attribute, or a string that reaches the operator through a
 * message call.
 */
function readCopyLiterals(catalogueValues, catalogueKeys) {
  const unrouted = [];
  const unroutedValues = new Set();
  const usedKeys = new Set();
  const foreign = new Set();

  const copyAttributes = new Set([
    'title',
    'placeholder',
    'label',
    'aria-label',
    'description',
    'message',
    'tooltip',
    'emptyMessage',
    'emptyText',
    'hint',
    'subtitle',
    'confirmLabel',
    'cancelLabel',
    'submitLabel',
    'text',
    'content',
    'helperText',
    'errorMessage',
    'successMessage',
    'toastMessage',
    'caption',
    'summary',
    'detail',
  ]);

  const ignoredAttributes = new Set([
    'className',
    'style',
    'id',
    'key',
    'type',
    'href',
    'src',
    'role',
    'name',
    'value',
    'variant',
    'size',
    'tone',
    'icon',
    'as',
    'htmlFor',
    'target',
    'rel',
    'color',
    'width',
    'height',
    'viewBox',
    'fill',
    'stroke',
    'strokeWidth',
    'd',
    'cx',
    'cy',
    'r',
    'rx',
    'ry',
    'x',
    'y',
    'x1',
    'y1',
    'x2',
    'y2',
    'offset',
    'stopColor',
    'gradientUnits',
    'data-testid',
    'data-slot',
    'data-zv-motion',
  ]);

  const messageCalls = /^(showToast|notify|setToast|setError|setMessage|toast|alert)/;

  const config = loadConfig();

  for (const surface of config.codeSurfaces) {
    const absolute = path.join(repoRoot, surface);
    if (!fs.existsSync(absolute)) continue;

    for (const file of walk(absolute, ['.ts', '.tsx'])) {
      const relative = toPosix(path.relative(repoRoot, file));
      const content = fs.readFileSync(file, 'utf8');
      const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true);

      const record = (node, kind) => {
        const text = node.text.trim();
        if (!text || !/[a-zA-Z]/.test(text)) return;

        if (catalogueValues.has(text)) {
          unrouted.push({ file: relative, line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1, text, kind });
          return;
        }
        foreign.add(text);
      };

      const visit = (node) => {
        if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer)) {
          const name = node.name.getText(sourceFile);
          if (copyAttributes.has(name) && !ignoredAttributes.has(name)) {
            record(node.initializer, `attribute:${name}`);
          }
        }

        if (ts.isJsxText(node)) {
          const text = node.getText(sourceFile).trim();
          if (text.length > 0 && catalogueValues.has(text)) {
            unrouted.push({
              file: relative,
              line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
              text,
              kind: 'jsx-text',
            });
          }
        }

        if (ts.isCallExpression(node) && node.arguments.length > 0) {
          const callee = node.expression.getText(sourceFile);
          if (messageCalls.test(callee)) {
            for (const argument of node.arguments) {
              if (ts.isStringLiteral(argument)) record(argument, `call:${callee}`);
            }
          }
        }

        if (ts.isCallExpression(node)) {
          const callee = node.expression.getText(sourceFile);
          if (callee === 't' || callee.endsWith('.t')) {
            const first = node.arguments[0];
            if (first && ts.isStringLiteral(first)) usedKeys.add(first.text);
          }
        }

        // A key that is looked up through a variable is still used. The gate
        // counts a key that appears anywhere in the code as used.
        if (ts.isStringLiteral(node) && catalogueKeys.has(node.text)) {
          usedKeys.add(node.text);
        }

        ts.forEachChild(node, visit);
      };

      visit(sourceFile);
    }
  }

  return { unrouted, unroutedValues, usedKeys, foreign };
}

function run() {
  const config = loadConfig();
  const failures = [];

  const catalogue = readCatalogue();
  const catalogueValues = new Set(catalogue.values());

  // 1 + 2. The catalogues.
  const dictionariesDirectory = path.join(repoRoot, config.dictionariesDir);
  const dictionaryFiles = fs
    .readdirSync(dictionariesDirectory)
    .filter((name) => name.endsWith('.ts') && name !== 'index.ts')
    .map((name) => path.join(config.dictionariesDir, name));

  const localesWithCatalogue = new Set();
  let totalTranslations = 0;

  for (const file of dictionaryFiles) {
    const locale = path.basename(file, '.ts');
    localesWithCatalogue.add(locale);
    const keys = readLocaleKeys(path.join(repoRoot, file));
    totalTranslations += keys.length;

    for (const key of keys) {
      if (!catalogue.has(key)) {
        failures.push({ kind: 'unknown-key', file, detail: `'${key}' is not declared in the English catalogue` });
      }
    }
  }

  const localeRegistry = fs.readFileSync(path.join(repoRoot, config.localeRegistry), 'utf8');
  const localeBlock = localeRegistry.match(/ZAVORTH_LOCALES\s*=\s*\[([\s\S]*?)\]\s*as const/);
  if (!localeBlock) {
    console.error('[i18n] Could not read the locale registry.');
    process.exit(1);
  }
  const declaredLocales = [];
  for (const match of localeBlock[1].matchAll(/'([^']+)'/g)) declaredLocales.push(match[1]);

  for (const locale of declaredLocales) {
    if (!localesWithCatalogue.has(locale)) {
      failures.push({ kind: 'missing-catalogue', detail: `the product ships '${locale}' but there is no catalogue for it` });
    }
  }
  for (const file of dictionaryFiles) {
    const locale = path.basename(file, '.ts');
    if (!declaredLocales.includes(locale)) {
      failures.push({ kind: 'unknown-locale', file, detail: `'${locale}' has a catalogue but the product does not ship it` });
    }
  }

  // 3. The coverage never shrinks.
  const baselinePath = path.join(repoRoot, config.baseline);
  const baseline = fs.existsSync(baselinePath) ? JSON.parse(fs.readFileSync(baselinePath, 'utf8')) : {};

  const fullyCovered = dictionaryFiles.filter((file) => {
    const locale = path.basename(file, '.ts');
    return locale !== 'en' && readLocaleKeys(path.join(repoRoot, file)).length === catalogue.size;
  }).length;

  const measurement = {
    catalogueKeys: catalogue.size,
    locales: declaredLocales.length,
    translatedLocales: fullyCovered,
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

  // 4. English-first.
  //
  // The rule is not a list of Portuguese words: it is that the code speaks
  // English. A string literal with an accented letter is copy that was never
  // translated, wherever it came from. The marker list still watches the
  // comments, where a sentence can hide.
  const markerPattern = new RegExp(`\\b(${config.portugueseMarkers.join('|')})\\b`, 'i');
  const nonEnglishLiteral = /[À-ɏͰ-῿Ⰰ-퟿豈-￿]/u;
  const ignoredDirectories = new Set(['node_modules', 'dist', 'dist-electron', 'build', 'coverage']);

  for (const surface of config.codeSurfaces) {
    const absolute = path.join(repoRoot, surface);
    if (!fs.existsSync(absolute)) continue;

    for (const file of walk(absolute, ['.ts', '.tsx'])) {
      const relative = toPosix(path.relative(repoRoot, file));
      if (config.catalogueExemptions.some((exemption) => relative.includes(exemption))) continue;

      const content = fs.readFileSync(file, 'utf8');
      const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true);

      const visit = (node) => {
        // JSX text is not a string literal, but it is copy the user reads.
        const isCopyNode = ts.isStringLiteral(node) || ts.isJsxText(node);
        if (isCopyNode && nonEnglishLiteral.test(node.text)) {
          failures.push({
            kind: 'non-english-copy',
            file: relative,
            line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
            detail: node.text.trim().slice(0, 120),
          });
        }
        ts.forEachChild(node, visit);
      };

      visit(sourceFile);

      const lines = content.split(/\r?\n/);
      lines.forEach((line, index) => {
        if (markerPattern.test(line)) {
          failures.push({ kind: 'non-english-copy', file: relative, line: index + 1, detail: line.trim().slice(0, 120) });
        }
      });
    }
  }

  // 5 + 6. The catalogue and the code agree.
  const { unrouted, usedKeys, foreign } = readCopyLiterals(catalogueValues, catalogue);

  for (const entry of unrouted) {
    failures.push({
      kind: 'unrouted-copy',
      file: entry.file,
      line: entry.line,
      detail: `"${entry.text}" belongs to the catalogue and must be routed through the translator`,
    });
  }

  for (const key of catalogue.keys()) {
    if (!usedKeys.has(key)) {
      failures.push({ kind: 'dead-key', detail: `'${key}' is declared but no component asks for it` });
    }
  }

  // The copy that is not a catalogue value is measured, not hidden.
  const unroutedCount = foreign.size;
  const unroutedCeiling = baseline.unroutedLiterals;
  if (typeof unroutedCeiling === 'number' && unroutedCount > unroutedCeiling) {
    failures.push({
      kind: 'unrouted-growth',
      detail: `${unroutedCount} literals are not catalogue values (ceiling ${unroutedCeiling}); the measure only goes down`,
    });
  }

  if (jsonOutput) {
    console.log(JSON.stringify({ passed: failures.length === 0, measurement, unroutedLiterals: unroutedCount, failures }, null, 2));
    process.exit(failures.length === 0 ? 0 : 1);
  }

  console.log('\n======================================================');
  console.log('   ZAVORTH ARCHITECTURAL CI LOCALIZATION GATE');
  console.log('======================================================\n');

  console.log(`Catalogue keys:        ${measurement.catalogueKeys}`);
  console.log(`Locales shipped:       ${measurement.locales}`);
  console.log(`Locales fully covered: ${measurement.translatedLocales}`);
  console.log(`Translated messages:   ${measurement.totalTranslations}`);
  console.log(`Literals not in the catalogue: ${unroutedCount}` + (typeof unroutedCeiling === 'number' ? ` (ceiling ${unroutedCeiling})` : ''));
  console.log('');

  if (failures.length > 0) {
    console.error('[i18n] CI FAILURE:\n');
    for (const failure of failures.slice(0, 40)) {
      const where = failure.file ? `${failure.file}${failure.line ? `:${failure.line}` : ''}` : 'config';
      console.error(`  - [${failure.kind}] ${where}: ${failure.detail}`);
    }
    if (failures.length > 40) console.error(`  ...and ${failures.length - 40} more.`);
    console.error('');
    process.exit(1);
  }

  console.log('[i18n] PASS: the catalogues are consistent and the coverage holds.\n');
  process.exit(0);
}

run();
