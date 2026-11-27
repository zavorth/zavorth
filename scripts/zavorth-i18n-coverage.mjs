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
 * The gate proves seven things:
 *   1. every key a locale declares exists in the English catalogue;
 *   2. every locale the product ships has a catalogue;
 *   3. the translation coverage never shrinks;
 *   4. the code is English-first: no Portuguese copy outside the catalogues;
 *   5. no string that belongs to the catalogue is still hardcoded in the
 *      code — every catalogue value has to be routed through the translator;
 *   6. no catalogue key is dead — every key is used by the code;
 *   7. no artificial locale marker is presented as a translation.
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

/** Every key, value, and source line a locale declares. */
function readLocaleEntries(file) {
  const content = fs.readFileSync(file, 'utf8');
  const entries = [];
  const pattern = /^\s*'([^']+)'\s*:\s*'((?:[^'\\]|\\.)*)'/gm;
  let match = pattern.exec(content);
  while (match) {
    entries.push({
      key: match[1],
      value: match[2].replace(/\\'/g, "'"),
      line: content.slice(0, match.index).split(/\r?\n/).length,
    });
    match = pattern.exec(content);
  }
  return entries;
}

/** Every key a locale declares. */
function readLocaleKeys(file) {
  return readLocaleEntries(file).map((entry) => entry.key);
}

function readTypedCopyBundleLines(sourceFile) {
  const ranges = [];
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      /^[A-Z][A-Z0-9_]*_COPY$/.test(node.name.text) &&
      node.type?.getText(sourceFile).endsWith('CopyBundle')
    ) {
      ranges.push({
        start: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
        end: sourceFile.getLineAndCharacterOfPosition(node.end).line + 1,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return ranges;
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
function unwrapCopyExpression(node) {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function readCopyExpression(node, sourceFile) {
  const expression = unwrapCopyExpression(node);
  if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) {
    return [expression.text];
  }
  if (ts.isTemplateExpression(expression)) {
    let text = expression.head.text;
    for (const span of expression.templateSpans) {
      text += `{${span.expression.getText(sourceFile).trim()}}${span.literal.text}`;
    }
    return [text];
  }
  if (ts.isConditionalExpression(expression)) {
    return [
      ...readCopyExpression(expression.whenTrue, sourceFile),
      ...readCopyExpression(expression.whenFalse, sourceFile),
    ];
  }
  if (ts.isBinaryExpression(expression)) {
    if (expression.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = readCopyExpression(expression.left, sourceFile);
      const right = readCopyExpression(expression.right, sourceFile);
      return left.flatMap((leftText) => right.map((rightText) => `${leftText}${rightText}`));
    }
    if (
      expression.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
      expression.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
      expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
    ) {
      return [
        ...readCopyExpression(expression.left, sourceFile),
        ...readCopyExpression(expression.right, sourceFile),
      ];
    }
  }
  return [];
}

function isTypedDefinitionMember(node, sourceFile) {
  for (let current = node.parent; current; current = current.parent) {
    if (!ts.isVariableDeclaration(current)) continue;
    if (!ts.isIdentifier(current.name) || !/^[A-Z][A-Z0-9_]*$/.test(current.name.text)) return false;
    const type = current.type?.getText(sourceFile) ?? '';
    if (!type || type.endsWith('CopyBundle')) return false;
    return type.includes('[]') || type.includes('ReadonlyArray') || type.includes('Readonly<');
  }
  return false;
}

function readCopyLiterals(catalogueValues, catalogueKeys) {
  const unrouted = [];
  const usedKeys = new Set();
  const foreign = new Set();
  const foreignOccurrences = [];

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
  const technicalExemptions = new Set(
    (config.technicalCopyExemptions ?? []).map((entry) => `${entry.file}\0${entry.kind}\0${entry.value}`),
  );

  for (const surface of config.codeSurfaces) {
    const absolute = path.join(repoRoot, surface);
    if (!fs.existsSync(absolute)) continue;

    for (const file of walk(absolute, ['.ts', '.tsx'])) {
      const relative = toPosix(path.relative(repoRoot, file));
      const content = fs.readFileSync(file, 'utf8');
      const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true);

      const recordText = (value, node, kind) => {
        const text = value.replace(/\s+/g, ' ').trim();
        const measurableText = text.replace(/\{[^{}]*\}/g, '');
        if (!measurableText || !/[a-zA-Z]/.test(measurableText)) return;
        if (technicalExemptions.has(`${relative}\0${kind}\0${text}`)) return;

        if (catalogueValues.has(text)) {
          unrouted.push({ file: relative, line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1, text, kind });
          return;
        }
        if (catalogueKeys.has(text)) return;
        foreign.add(text);
        foreignOccurrences.push({
          file: relative,
          line: sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1,
          text,
          kind,
        });
      };

      const recordExpression = (expression, kind) => {
        for (const text of readCopyExpression(expression, sourceFile)) {
          recordText(text, expression, kind);
        }
      };

      const visit = (node) => {
        if (ts.isJsxAttribute(node) && node.initializer) {
          const name = node.name.getText(sourceFile);
          if (copyAttributes.has(name) && !ignoredAttributes.has(name)) {
            if (ts.isStringLiteral(node.initializer)) {
              recordExpression(node.initializer, `attribute:${name}`);
            } else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) {
              recordExpression(node.initializer.expression, `attribute:${name}`);
            }
          }
        }

        if (ts.isJsxText(node)) {
          recordText(node.text, node, 'jsx-text');
        }

        if (
          ts.isPropertyAssignment(node) &&
          (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
          copyAttributes.has(node.name.text) &&
          isTypedDefinitionMember(node, sourceFile)
        ) {
          recordExpression(node.initializer, `definition:${node.name.text}`);
        }

        if (ts.isCallExpression(node) && node.arguments.length > 0) {
          const callee = node.expression.getText(sourceFile);
          if (messageCalls.test(callee)) {
            for (const argument of node.arguments) {
              recordExpression(argument, `call:${callee}`);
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

  return { unrouted, usedKeys, foreign, foreignOccurrences };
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
    const entries = readLocaleEntries(path.join(repoRoot, file));
    const keys = entries.map((entry) => entry.key);
    totalTranslations += keys.length;

    const repeatedPrefixes = new Map();
    for (const entry of entries) {
      const marker = entry.value.match(/^\[[^\]]+\]\s+/)?.[0];
      if (marker) {
        failures.push({
          kind: 'artificial-locale-marker',
          file,
          line: entry.line,
          detail: `'${entry.key}' starts with artificial locale marker '${marker.trim()}'`,
        });
      }

      const prefix = entry.value.match(/^(.{1,40}?) \u00b7 /u)?.[1];
      if (!prefix) continue;
      const prefixedEntries = repeatedPrefixes.get(prefix) ?? [];
      prefixedEntries.push(entry);
      repeatedPrefixes.set(prefix, prefixedEntries);
    }

    // Generated locale labels followed by copied prose are not translations.
    for (const [prefix, prefixedEntries] of repeatedPrefixes) {
      if (prefixedEntries.length < 10) continue;
      failures.push({
        kind: 'artificial-locale-prefix',
        file,
        detail: `${prefixedEntries.length} values start with repeated artificial prefix '${prefix} \u00b7 '; examples: ${prefixedEntries.slice(0, 3).map((entry) => entry.key).join(', ')}`,
      });
    }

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
  // comments, where a sentence can hide. Explicitly typed copy bundles are
  // catalogs; only their declaration lines are outside the English-first rule.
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
      const typedCopyBundleLines = readTypedCopyBundleLines(sourceFile);
      const isTypedCopyBundleLine = (line) =>
        typedCopyBundleLines.some((range) => line >= range.start && line <= range.end);

      const visit = (node) => {
        // JSX text is not a string literal, but it is copy the user reads.
        const isCopyNode = ts.isStringLiteral(node) || ts.isJsxText(node);
        if (isCopyNode && nonEnglishLiteral.test(node.text)) {
          const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
          if (!isTypedCopyBundleLine(line)) {
            failures.push({
              kind: 'non-english-copy',
              file: relative,
              line,
              detail: node.text.trim().slice(0, 120),
            });
          }
        }
        ts.forEachChild(node, visit);
      };

      visit(sourceFile);

      const lines = content.split(/\r?\n/);
      lines.forEach((line, index) => {
        const lineNumber = index + 1;
        if (markerPattern.test(line) && !isTypedCopyBundleLine(lineNumber)) {
          failures.push({ kind: 'non-english-copy', file: relative, line: lineNumber, detail: line.trim().slice(0, 120) });
        }
      });
    }
  }

  // 5 + 6. The catalogue and the code agree.
  const { unrouted, usedKeys, foreign, foreignOccurrences } = readCopyLiterals(catalogueValues, catalogue);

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
    console.log(JSON.stringify({ passed: failures.length === 0, measurement, unroutedLiterals: unroutedCount, failures, foreignOccurrences }, null, 2));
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
