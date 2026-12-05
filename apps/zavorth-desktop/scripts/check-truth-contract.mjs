#!/usr/bin/env node
/**
 * Zero-mock / truth-contract gate for Zavorth Desktop.
 *
 * The renderer must never import backend gateway configuration, must never
 * seed availability or latency from a catalog, and must never ship a demo
 * skill or a fabricated balance. This check is intentionally dumb: a fast,
 * grep-shaped regression net that fails before a mock can reach a user.
 *
 * Run: npm run truth:check
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcRoot = join(appRoot, 'src');

const SKIP_DIRECTORIES = new Set(['node_modules', 'dist', 'dist-electron', 'coverage', '__snapshots__']);
const SKIP_FILE = /\.(test|spec|stories)\.[cm]?[jt]sx?$/;

const RULES = [
  {
    id: 'truth/backend-import',
    description: 'Renderer must not import backend gateway configuration.',
    test: /(?:from\s+|require\(\s*)['"][^'"]*ai-gateway[^'"]*['"]/,
    scope: 'all',
  },
  {
    id: 'truth/catalog-fallback',
    description: 'A model selector fallback catalog is not allowed; only probed models are selectable.',
    test: /\bCATALOG_MODELS\b/,
    scope: 'all',
  },
  {
    id: 'truth/fake-latency',
    description: 'Latency and TTFT may only come from a measurement, never a literal.',
    test: /\b(?:latencyMs|ttftMs)\s*:\s*\d+(?:\.\d+)?\b/,
    scope: 'provider',
  },
  {
    id: 'truth/fake-provider-status',
    description: "Provider status 'ready' is not a valid measured state; use connected/configured.",
    test: /\bstatus\s*:\s*['"]ready['"]/,
    scope: 'provider',
  },
  {
    id: 'truth/demo-skill',
    description: 'Demo skills and placeholder marketplace entries must not ship.',
    test: /['"]demo-skill['"]|brandIcon['"]?\s*:\s*['"]demo-skill['"]/,
    scope: 'all',
  },
  {
    id: 'truth/fake-balance',
    description: 'Fabricated account balances are forbidden.',
    test: /\bavailableBalance\s*:\s*1000000\b/,
    scope: 'all',
  },
  {
    id: 'truth/mock-module',
    description: 'Production renderer must not import mock or fixture modules.',
    test: /(?:from\s+|require\(\s*)['"][^'"]*(?:__mocks__|\/mocks\/|\/fixtures\/)[^'"]*['"]/,
    scope: 'all',
  },
];

function walk(directory, files = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name)) continue;
      walk(join(directory, entry.name), files);
      continue;
    }
    if (!entry.isFile()) continue;
    if (!/\.[cm]?[jt]sx?$/.test(entry.name)) continue;
    if (SKIP_FILE.test(entry.name)) continue;
    files.push(join(directory, entry.name));
  }
  return files;
}

function isProviderScope(filePath) {
  const rel = relative(appRoot, filePath).replaceAll('\\', '/');
  return rel.startsWith('src/core/providers/') || rel.includes('/zones/composer/');
}

const files = walk(srcRoot);
const violations = [];

for (const file of files) {
  const rel = relative(appRoot, file).replaceAll('\\', '/');
  const source = readFileSync(file, 'utf8');
  const lines = source.split(/\r?\n/);

  for (const rule of RULES) {
    if (rule.scope === 'provider' && !isProviderScope(file)) continue;

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (!line || line.trimStart().startsWith('//') || line.trimStart().startsWith('*')) continue;
      if (!rule.test.test(line)) continue;
      violations.push({
        file: rel,
        line: index + 1,
        rule: rule.id,
        description: rule.description,
        snippet: line.trim().slice(0, 160),
      });
    }
  }
}

if (violations.length > 0) {
  console.error(`Truth contract violations: ${violations.length}\n`);
  for (const violation of violations) {
    console.error(`  ${violation.file}:${violation.line}  [${violation.rule}]`);
    console.error(`    ${violation.description}`);
    console.error(`    ${violation.snippet}\n`);
  }
  console.error('Fix the source or narrow the rule only if the pattern is provably truthful.');
  process.exit(1);
}

console.log(`Truth contract: clean (${files.length} source files scanned).`);
