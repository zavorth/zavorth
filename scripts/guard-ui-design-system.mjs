#!/usr/bin/env node
/**
 * @file scripts/guard-ui-design-system.mjs
 *
 * Design System Integrity Guard — prevents regression of the "made-by-AI" UI
 * anti-patterns eliminated during Zavorth hardening (Fases 1-4).
 *
 * Fails (exit 1) if any of the following are found in UI source files:
 *   1. Emojis used as icons (e.g. 🚀, 📊, 🔧, ⚡, 🧠, 📄)
 *   2. Inline SVG icons hand-rolled (duplicate of Tabler/Lucide icons)
 *   3. Inline style objects with literal colors (style={{ color: '#...' }})
 *   4. Tailwind magic color classes not derived from --ui-* tokens
 *
 * Exit codes:
 *   0 = all clean
 *   1 = violations found
 */

import fs from 'node:fs';
import path from 'node:path';

// Directories to scan (UI surfaces only)
const SCAN_DIRS = [
  'src/ai-gateway/app',
  'src/ai-gateway/shared/components',
  'src/presentation/cli',
  'apps/zavorth-desktop/src',
];

// Extensions to inspect
const EXTS = ['.ts', '.tsx', '.jsx', '.js'];

// Emoji regex — matches common UI emoji (symbols, faces, objects, flags), not
// random punctuation or letters.
const EMOJI_RE = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}\u{1F000}-\u{1FAFF}]/u;

// Tailwind magic color classes (not --ui-* tokens)
const MAGIC_TW_RE = /(?:bg|text|border|ring|divide|fill|stroke|shadow)-(?:red|amber|yellow|green|emerald|cyan|blue|indigo|violet|fuchsia|pink|rose)-\d+(?:\/\d+)?/g;

// Inline SVG opening tag (hand-rolled icon)
const INLINE_SVG_RE = /<svg\b[^>]*>/gu;

// Literal color in style object
const INLINE_STYLE_COLOR_RE = /(?:color|backgroundColor|background|borderColor|stroke|fill)\s*:\s*['"]#[0-9a-fA-F]{3,8}/gu;

// --- helpers ---

function* walkFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist') continue;
      yield* walkFiles(full);
    } else if (EXTS.some((e) => entry.name.endsWith(e))) {
      if (entry.name.includes('.test.') || entry.name.includes('.spec.')) continue;
      if (entry.name.includes('Icons.tsx') || entry.name === 'brand-icon.ts') continue;
      yield full;
    }
  }
}

function scanFile(file) {
  const issues = [];
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split('\n');

  // 1. Emojis as icons
  for (let i = 0; i < lines.length; i++) {
    if (EMOJI_RE.test(lines[i])) {
      issues.push(file + ':' + (i + 1) + ': emoji used as icon: ' + lines[i].trim().slice(0, 80));
    }
  }

  // 2. Inline SVG icons
  let svgMatch;
  while ((svgMatch = INLINE_SVG_RE.exec(content)) !== null) {
    const start = svgMatch.index;
    const lineNum = content.substring(0, start).split('\n').length;
    issues.push(file + ':' + lineNum + ': inline SVG icon (use Tabler/Lucide instead)');
  }

  // 3. Inline style with literal color
  while ((svgMatch = INLINE_STYLE_COLOR_RE.exec(content)) !== null) {
    const start = svgMatch.index;
    const lineNum = content.substring(0, start).split('\n').length;
    issues.push(file + ':' + lineNum + ': inline style with literal color');
  }

  // 4. Magic Tailwind color classes
  while ((svgMatch = MAGIC_TW_RE.exec(content)) !== null) {
    const start = svgMatch.index;
    const lineNum = content.substring(0, start).split('\n').length;
    issues.push(file + ':' + lineNum + ': magic Tailwind color class: ' + svgMatch[0]);
  }

  return issues;
}

let totalIssues = 0;

for (const dir of SCAN_DIRS) {
  if (!fs.existsSync(dir)) continue;
  for (const file of walkFiles(dir)) {
    const issues = scanFile(file);
    if (issues.length > 0) {
      totalIssues += issues.length;
      for (const issue of issues) {
        console.error('[guard-ui] ' + issue);
      }
    }
  }
}

if (totalIssues > 0) {
  console.error('\n[guard-ui] ' + totalIssues + ' design system violation(s) found.');
  console.error('[guard-ui] Fix the issues above or add an explicit exception.');
  process.exit(1);
}

console.log('[guard-ui] OK — no design system violations.');
process.exit(0);
