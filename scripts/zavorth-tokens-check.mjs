#!/usr/bin/env node
/**
 * @file scripts/zavorth-tokens-check.mjs
 *
 * Design Token Integrity Gate.
 *
 * The shared package declares its tokens in CSS, and hosts consume them
 * through Tailwind utilities. Nothing in the type system connects the two, so
 * a typo such as `shadow-zv-xs` — a utility that no token backs — compiles
 * and then renders nothing.
 *
 * This gate closes that hole:
 *   1. every `--zv-*` custom property that the code reads must be declared;
 *   2. every `zv-*` Tailwind utility that the code uses must exist in the
 *      Tailwind bridge;
 *   3. every Tailwind bridge entry must point at a declared token.
 *
 * Exit codes:
 *   0 = the token graph is consistent
 *   1 = a token or a utility is missing, or points at nothing
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const uiPackageRoot = path.join(repoRoot, 'packages', 'zavorth-ui');

const TOKEN_FILES = [
  'packages/zavorth-ui/src/tokens/static.css',
  'packages/zavorth-ui/src/tokens/skin.css',
  'packages/zavorth-ui/src/tokens/foundation.css',
  'packages/zavorth-ui/src/tokens/alias.css',
  'packages/zavorth-ui/src/tokens/specific.css',
];

const BRIDGE_FILE = 'packages/zavorth-ui/src/tailwind.css';

const SCAN_ROOTS = [
  'packages/zavorth-ui/src',
  'apps/zavorth-desktop/src',
  'apps/zavorth-desktop/electron',
];

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.css'];
const IGNORED_DIRECTORIES = new Set(['node_modules', 'dist', 'dist-electron', 'coverage']);

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function read(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

/** Every custom property declared by a token stylesheet. */
function collectDeclaredTokens(relativePaths) {
  const declared = new Set();
  for (const relativePath of relativePaths) {
    const content = read(relativePath);
    for (const match of content.matchAll(/(--zv-[a-z0-9-]+)\s*:/g)) {
      declared.add(match[1]);
    }
  }
  return declared;
}

/** Every utility name the Tailwind bridge exposes, per namespace. */
function collectBridgeUtilities() {
  const content = read(BRIDGE_FILE);
  const colors = new Set();
  const shadows = new Set();

  for (const match of content.matchAll(/--color-(zv-[a-z0-9-]+)\s*:/g)) {
    colors.add(match[1]);
  }
  for (const match of content.matchAll(/--shadow-(zv-[a-z0-9-]+)\s*:/g)) {
    shadows.add(match[1]);
  }

  return { colors, shadows };
}

/** Every token the bridge entry points at. */
function collectBridgeReferences() {
  const content = read(BRIDGE_FILE);
  const references = new Set();
  for (const match of content.matchAll(/var\((--zv-[a-z0-9-]+)\)/g)) {
    references.add(match[1]);
  }
  return references;
}

function* walkFiles(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRECTORIES.has(entry.name)) continue;
      yield* walkFiles(path.join(dir, entry.name));
      continue;
    }
    if (!SOURCE_EXTENSIONS.some((extension) => entry.name.endsWith(extension))) continue;
    if (/\.(test|spec|mock)\./.test(entry.name)) continue;
    yield path.join(dir, entry.name);
  }
}

const declaredTokens = collectDeclaredTokens(TOKEN_FILES);
const bridge = collectBridgeUtilities();
const bridgeReferences = collectBridgeReferences();
const bridgeUtilities = new Set([...bridge.colors, ...bridge.shadows]);

const failures = [];

// 1. The bridge must not point at a token that does not exist.
for (const reference of bridgeReferences) {
  if (!declaredTokens.has(reference)) {
    failures.push({
      kind: 'bridge-reference',
      detail: `${reference} is used by the Tailwind bridge but is not declared`,
    });
  }
}

// 2. The bridge must expose the namespaces the code consumes.
for (const utility of bridgeUtilities) {
  const isShadow = utility.startsWith('zv-') && bridge.shadows.has(utility);
  const isColor = bridge.colors.has(utility);
  if (!isShadow && !isColor) {
    failures.push({
      kind: 'bridge-utility',
      detail: `${utility} is exposed by the bridge but belongs to no namespace`,
    });
  }
}

// 3. The code must only read declared tokens and use declared utilities.
const UTILITY_PREFIXES = [
  'accent',
  'bg',
  'border',
  'caret',
  'decoration',
  'divide',
  'fill',
  'from',
  'outline',
  'placeholder',
  'ring',
  'shadow',
  'stroke',
  'text',
  'to',
  'via',
];

const utilityPattern = new RegExp(
  `(?:${UTILITY_PREFIXES.join('|')})-(zv-[a-z0-9-]+)`,
  'g',
);
const tokenReferencePattern = /var\((--zv-[a-z0-9-]+)\)/g;

for (const scanRoot of SCAN_ROOTS) {
  const absoluteRoot = path.join(repoRoot, scanRoot);
  for (const file of walkFiles(absoluteRoot)) {
    const relativePath = toPosix(path.relative(repoRoot, file));
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);

    lines.forEach((line, index) => {
      for (const match of line.matchAll(tokenReferencePattern)) {
        if (!declaredTokens.has(match[1])) {
          failures.push({
            kind: 'undeclared-token',
            file: relativePath,
            line: index + 1,
            detail: `${match[1]} is not declared by any token stylesheet`,
          });
        }
      }

      for (const match of line.matchAll(utilityPattern)) {
        const utility = match[1];
        if (!bridgeUtilities.has(utility)) {
          failures.push({
            kind: 'unknown-utility',
            file: relativePath,
            line: index + 1,
            detail: `${utility} has no entry in the Tailwind bridge`,
          });
        }
      }
    });
  }
}

if (failures.length > 0) {
  console.error('[zavorth-tokens] Design token graph is broken:\n');
  for (const failure of failures) {
    const where = failure.file ? `${failure.file}:${failure.line}` : 'tailwind.css';
    console.error(`  - [${failure.kind}] ${where}: ${failure.detail}`);
  }
  console.error(`\n${failures.length} problem(s) found.`);
  process.exit(1);
}

console.log(
  `[zavorth-tokens] PASS: ${declaredTokens.size} declared tokens, ` +
    `${bridge.colors.size} colour utilities, ${bridge.shadows.size} shadow utilities.`,
);
