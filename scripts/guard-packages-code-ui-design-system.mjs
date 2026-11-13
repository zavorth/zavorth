#!/usr/bin/env node
/**
 * @file scripts/guard-packages-code-ui-design-system.mjs
 *
 * Design System Integrity Ratchet for packages/code — prevents regression of AI-generated UI
 * anti-patterns (emojis as icons, hand-rolled inline SVGs, hardcoded inline
 * styles, and magic Tailwind color classes).
 *
 * Ceilings only decrease via --update-baseline (monotonic ratchet, identical
 * to agnostic-ratchet and env-boundary-ratchet).
 *
 * Exit codes:
 *   0 = all metrics within ceilings
 *   1 = violations exceeded architectural ceilings
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configPath = path.join(repoRoot, 'config', 'packages-code-ui-design-system-ratchet.json');
const updateBaseline = process.argv.includes('--update-baseline');
const jsonOutput = process.argv.includes('--json');

const EXTS = ['.ts', '.tsx', '.jsx', '.js'];

// Emoji regex — matches common UI emoji (symbols, faces, objects, flags)
const EMOJI_RE = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}\u{1F000}-\u{1FAFF}]/u;

// Tailwind magic color classes (not --ui-* tokens)
const MAGIC_TW_RE = /(?:bg|text|border|ring|divide|fill|stroke|shadow)-(?:red|amber|yellow|green|emerald|cyan|blue|indigo|violet|fuchsia|pink|rose)-\d+(?:\/\d+)?/g;

// Inline SVG opening tag (hand-rolled icon)
const INLINE_SVG_RE = /<svg\b[^>]*>/gu;

// Literal color in style object
const INLINE_STYLE_COLOR_RE = /(?:color|backgroundColor|background|borderColor|stroke|fill)\s*:\s*['"]#[0-9a-fA-F]{3,8}/gu;

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function loadConfig() {
  if (!fs.existsSync(configPath)) {
    console.error(`Missing UI design system ratchet configuration at: ${toPosix(path.relative(repoRoot, configPath))}`);
    console.error('Run: node scripts/guard-packages-code-ui-design-system.mjs --update-baseline');
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

function* walkFiles(dir, ignoredDirs) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (ignoredDirs.has(entry.name)) continue;
      yield* walkFiles(full, ignoredDirs);
    } else if (EXTS.some((e) => entry.name.endsWith(e))) {
      if (entry.name.includes('.test.') || entry.name.includes('.spec.') || entry.name.includes('.mock.')) continue;
      if (entry.name.includes('Icons.tsx') || entry.name === 'brand-icon.ts') continue;
      yield full;
    }
  }
}

/**
 * Declared exemptions.
 *
 * A file whose content is data rather than style is exempt from the
 * categories it legitimately needs. The reason travels in the configuration,
 * so every exception is auditable instead of hiding behind a file name.
 *
 * Two shapes are accepted:
 *   "path": "reason"                       — exempt from every category
 *   "path": { reason, categories: [...] }   — exempt from the named ones only
 *
 * The scoped form is the default: it keeps the other ratchets watching the
 * file, so an exemption for a drawing never also hides an emoji.
 */
function readExemptions(config) {
  const exemptAll = new Set();
  const exemptByCategory = new Map();
  const categories = Object.keys(config.ceilings);

  for (const [file, declaration] of Object.entries(config.exemptions || {})) {
    if (typeof declaration === 'string') {
      exemptAll.add(file);
      continue;
    }
    const scoped = declaration?.categories ?? categories;
    for (const category of scoped) {
      if (!exemptByCategory.has(category)) exemptByCategory.set(category, new Set());
      exemptByCategory.get(category).add(file);
    }
  }

  return (category, file) =>
    exemptAll.has(file) || (exemptByCategory.get(category)?.has(file) ?? false);
}

function scanFiles(config) {
  const ignoredSet = new Set(config.ignoredPaths || ['node_modules', '.next', 'dist', 'dist-ops']);
  const scanDirs = config.scanDirs || [
    'packages/code/cli/src/cli',
    'packages/code/cli/src/tui',
  ];
  const isExempt = readExemptions(config);

  const categories = Object.keys(config.ceilings);
  const results = {};
  for (const cat of categories) {
    results[cat] = {
      category: cat,
      ceiling: config.ceilings[cat],
      count: 0,
      violations: [],
    };
  }

  for (const dirRel of scanDirs) {
    const dirAbs = path.join(repoRoot, dirRel);
    if (!fs.existsSync(dirAbs)) continue;

    for (const filePath of walkFiles(dirAbs, ignoredSet)) {
      const relPath = toPosix(path.relative(repoRoot, filePath));
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/);

      // 1. Emoji check
      if (categories.includes('emoji') && !isExempt('emoji', relPath)) {
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (EMOJI_RE.test(line)) {
            results.emoji.count++;
            results.emoji.violations.push({
              file: relPath,
              line: i + 1,
              snippet: line.trim().slice(0, 100),
            });
          }
        }
      }

      // 2. Inline SVG check
      if (categories.includes('svg') && !isExempt('svg', relPath)) {
        INLINE_SVG_RE.lastIndex = 0;
        let match;
        while ((match = INLINE_SVG_RE.exec(content)) !== null) {
          const lineNum = content.substring(0, match.index).split('\n').length;
          results.svg.count++;
          results.svg.violations.push({
            file: relPath,
            line: lineNum,
            snippet: match[0],
          });
        }
      }

      // 3. Inline style color check
      if (categories.includes('style') && !isExempt('style', relPath)) {
        INLINE_STYLE_COLOR_RE.lastIndex = 0;
        let match;
        while ((match = INLINE_STYLE_COLOR_RE.exec(content)) !== null) {
          const lineNum = content.substring(0, match.index).split('\n').length;
          results.style.count++;
          results.style.violations.push({
            file: relPath,
            line: lineNum,
            snippet: match[0],
          });
        }
      }

      // 4. Magic Tailwind classes check
      if (categories.includes('tailwind') && !isExempt('tailwind', relPath)) {
        MAGIC_TW_RE.lastIndex = 0;
        let match;
        while ((match = MAGIC_TW_RE.exec(content)) !== null) {
          const lineNum = content.substring(0, match.index).split('\n').length;
          results.tailwind.count++;
          results.tailwind.violations.push({
            file: relPath,
            line: lineNum,
            snippet: match[0],
          });
        }
      }
    }
  }

  return results;
}

function run() {
  const config = loadConfig();
  const scan = scanFiles(config);

  if (updateBaseline) {
    const newCeilings = {};
    for (const [category, data] of Object.entries(scan)) {
      newCeilings[category] = data.count;
    }

    const raised = Object.entries(newCeilings).filter(
      ([category, count]) => Number.isFinite(config.ceilings[category]) && count > config.ceilings[category],
    );
    if (raised.length > 0) {
      console.error('[guard-ui:packages-code] REFUSING baseline update: the ratchet is monotonic (ceilings only decrease).');
      for (const [category, count] of raised) {
        console.error(`  - ${category}: current ceiling ${config.ceilings[category]} -> proposed ${count} (+${count - config.ceilings[category]})`);
      }
      console.error('Fix design system violations, then run --update-baseline again.');
      process.exit(1);
    }

    const updatedConfig = {
      ...config,
      updatedAt: new Date().toISOString(),
      ceilings: newCeilings,
    };
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, `${JSON.stringify(updatedConfig, null, 2)}\n`, 'utf8');
    console.log(`[guard-ui:packages-code] Baseline successfully updated at ${toPosix(path.relative(repoRoot, configPath))}`);
    for (const [category, count] of Object.entries(newCeilings)) {
      console.log(`  - ${category}: ${count} occurrences`);
    }
    process.exit(0);
  }

  let failed = false;
  const failureDetails = [];
  const improvements = [];

  for (const [category, data] of Object.entries(scan)) {
    if (data.count > data.ceiling) {
      failed = true;
      failureDetails.push({ category, current: data.count, ceiling: data.ceiling });
    } else if (data.count < data.ceiling) {
      improvements.push({ category, current: data.count, ceiling: data.ceiling });
    }
  }

  if (jsonOutput) {
    console.log(JSON.stringify({ passed: !failed, scan, improvements, failureDetails }, null, 2));
    process.exit(failed ? 1 : 0);
  }

  console.log('\n======================================================');
  console.log('   ZAVORTH ARCHITECTURAL CI UI DESIGN SYSTEM RATCHET (packages/code)');
  console.log('======================================================\n');
  console.log('UI Design System Violations across scanned surfaces:');
  for (const [category, data] of Object.entries(scan)) {
    const icon = data.count > data.ceiling ? 'FAIL' : data.count < data.ceiling ? 'DOWN' : 'OK';
    console.log(`  [${icon}] ${category.padEnd(12)}: ${data.count} / ceiling ${data.ceiling} (occurrences)`);
  }

  if (improvements.length > 0) {
    console.log('\nRatchet Improvement Detected! Counts decreased:');
    for (const imp of improvements) {
      console.log(`  - ${imp.category}: ${imp.ceiling} -> ${imp.current}`);
    }
    console.log('Run "node scripts/guard-packages-code-ui-design-system.mjs --update-baseline" to lock in the new lower ceiling.\n');
  }

  if (failed) {
    console.error('\n[guard-ui:packages-code] CI FAILURE: UI design system ceiling exceeded!');
    console.error(`Design Invariant: "${config.intent}"\n`);
    for (const f of failureDetails) {
      console.error(`Category '${f.category}' exceeded ceiling: current ${f.current} > allowed ${f.ceiling}`);
      const samples = (scan[f.category].violations || []).slice(0, 10);
      for (const v of samples) {
        console.error(`  - ${v.file}:${v.line} -> ${v.snippet}`);
      }
    }
    console.error('');
    process.exit(1);
  }

  console.log('\n[guard-ui:packages-code] PASS: All UI design system metrics within architectural ceilings.\n');
  process.exit(0);
}

run();