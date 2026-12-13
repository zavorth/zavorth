#!/usr/bin/env node
/**
 * Desktop dependency-direction guard (ADR-058 Fase 5).
 *
 * Ratchets three layering edges of apps/zavorth-desktop/src:
 * - renderer -> electron imports (bridge contracts must move out of
 *   electron/bridge into a shared module; baseline reaches 0 with that move)
 * - core -> presentation static imports (dynamic surface lazy-loads in the
 *   builtin registry are the composition seam and stay excluded)
 * - presentation -> node builtin imports (must stay 0)
 *
 * Baselines only move down, in the same commit as the cleanup that earns
 * the reduction. Counting is statement-based (multiline imports included),
 * dynamic import() calls never count.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Renderer->electron reached 0 with the Fase 5 contract move (2026-12-13):
// bridge contracts now live in src/core/contracts, shared by both processes.
const BASELINE = {
  rendererElectronImports: 0,
  corePresentationStaticImports: 0,
  presentationNodeBuiltinImports: 0,
};

const srcRoot = path.join(repoRoot, 'apps/zavorth-desktop/src');
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
  }
}
walk(srcRoot);

const STATIC_FROM_RE = /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?[\s\S]*?\bfrom\s+['"]([^'"]+)['"]/g;
const SIDE_EFFECT_RE = /(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g;

let rendererElectronImports = 0;
let corePresentationStaticImports = 0;
let presentationNodeBuiltinImports = 0;

for (const file of files) {
  const rel = path.relative(repoRoot, file).split(path.sep).join('/');
  const text = fs.readFileSync(file, 'utf8');
  const targets = [];
  for (const match of text.matchAll(STATIC_FROM_RE)) targets.push(match[1]);
  for (const match of text.matchAll(SIDE_EFFECT_RE)) targets.push(match[1]);
  for (const target of targets) {
    if (target.includes('electron/')) rendererElectronImports += 1;
    if (rel.includes('/src/core/') && target.includes('presentation/')) {
      corePresentationStaticImports += 1;
    }
    if (rel.includes('/src/presentation/') && target.startsWith('node:')) {
      presentationNodeBuiltinImports += 1;
    }
  }
}

const counts = {
  rendererElectronImports,
  corePresentationStaticImports,
  presentationNodeBuiltinImports,
};

let failed = false;
console.log('[desktop-boundaries] counts vs baseline:');
for (const [key, baseline] of Object.entries(BASELINE)) {
  const ok = counts[key] <= baseline;
  if (!ok) failed = true;
  console.log(`  [${ok ? 'OK' : 'EXCEEDED'}] ${key}: ${counts[key]} / baseline ${baseline}`);
}

if (failed) {
  console.error(
    '[desktop-boundaries] FAIL: a dependency edge grew past its baseline. Fix the regression or (with justification) raise the baseline in this script.',
  );
  process.exit(1);
}
console.log('[desktop-boundaries] PASS');
