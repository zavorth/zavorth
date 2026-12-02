import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Ratchet test: UI design system integrity for packages/code.
 * Prevents regression of AI-generated UI anti-patterns:
 * - emojis as icons
 * - hand-rolled inline SVGs
 * - hardcoded inline styles
 * - magic Tailwind color classes (not --ui-* tokens)
 */

// Load ceilings from config file
const UI_CONFIG = JSON.parse(
  fs.readFileSync(path.join(PROJECT_ROOT, 'config', 'packages-code-ui-design-system-ratchet.json'), 'utf8')
) as {
  ceilings: Record<string, number>;
  scanDirs: string[];
  exemptions?: Record<string, { reason: string; categories: string[] }>;
};

const UI_CEILINGS = UI_CONFIG.ceilings;
const SCAN_DIRS = UI_CONFIG.scanDirs;
const EXEMPTIONS = UI_CONFIG.exemptions ?? {};

function isExempt(relPath: string, category: string): boolean {
  return Boolean(EXEMPTIONS[relPath]?.categories.includes(category));
}

const EXTS = ['.ts', '.tsx', '.jsx', '.js'];

const EMOJI_RE = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}\u{1F000}-\u{1FAFF}]/u;
const MAGIC_TW_RE = /(?:bg|text|border|ring|divide|fill|stroke|shadow)-(?:red|amber|yellow|green|emerald|cyan|blue|indigo|violet|fuchsia|pink|rose)-\d+(?:\/\d+)?/g;
const INLINE_SVG_RE = /<svg\b[^>]*>/gu;
const INLINE_STYLE_COLOR_RE = /(?:color|backgroundColor|background|borderColor|stroke|fill)\s*:\s*['"]#[0-9a-fA-F]{3,8}/gu;

function scanFiles() {
  const results: Record<string, { category: string; ceiling: number; count: number; violations: Array<{ file: string; line: number; snippet: string }> }> = {};

  for (const cat of Object.keys(UI_CEILINGS)) {
    results[cat] = { category: cat, ceiling: UI_CEILINGS[cat], count: 0, violations: [] };
  }

  for (const dirRel of SCAN_DIRS) {
    const dirAbs = path.join(PROJECT_ROOT, dirRel);
    try {
      const tracked = execSync(
        `git ls-files -- "${dirRel}/*.ts" "${dirRel}/**/*.ts" "${dirRel}/*.tsx" "${dirRel}/**/*.tsx"`,
        { cwd: PROJECT_ROOT, encoding: 'utf8', maxBuffer: 1024 * 1024 },
      ).trim();

      const files = tracked
        .split('\n')
        .filter(Boolean)
        .filter((f) => !f.includes('.test.') && !f.includes('.spec.') && !f.includes('.mock.'))
        .filter((f) => !f.includes('Icons.tsx') && !f.includes('brand-icon.ts'));

      for (const filePath of files) {
        const relPath = filePath.replace(/\\/g, '/');
        const rawContent = fs.readFileSync(path.join(PROJECT_ROOT, filePath), 'utf8');
        const lines = rawContent.split(/\r?\n/);

        // 1. Emoji check
        if (UI_CEILINGS.emoji !== undefined && !isExempt(relPath, 'emoji')) {
          for (let i = 0; i < lines.length; i++) {
            if (EMOJI_RE.test(lines[i])) {
              results.emoji.count++;
              results.emoji.violations.push({
                file: relPath,
                line: i + 1,
                snippet: lines[i].trim().slice(0, 100),
              });
            }
          }
        }

        // 2. Inline SVG check
        if (UI_CEILINGS.svg !== undefined && !isExempt(relPath, 'svg')) {
          INLINE_SVG_RE.lastIndex = 0;
          let match;
          while ((match = INLINE_SVG_RE.exec(rawContent)) !== null) {
            const lineNum = rawContent.substring(0, match.index).split('\n').length;
            results.svg.count++;
            results.svg.violations.push({
              file: relPath,
              line: lineNum,
              snippet: match[0],
            });
          }
        }

        // 3. Inline style color check
        if (UI_CEILINGS.style !== undefined && !isExempt(relPath, 'style')) {
          INLINE_STYLE_COLOR_RE.lastIndex = 0;
          let match;
          while ((match = INLINE_STYLE_COLOR_RE.exec(rawContent)) !== null) {
            const lineNum = rawContent.substring(0, match.index).split('\n').length;
            results.style.count++;
            results.style.violations.push({
              file: relPath,
              line: lineNum,
              snippet: match[0],
            });
          }
        }

        // 4. Magic Tailwind classes check
        if (UI_CEILINGS.tailwind !== undefined && !isExempt(relPath, 'tailwind')) {
          MAGIC_TW_RE.lastIndex = 0;
          let match;
          while ((match = MAGIC_TW_RE.exec(rawContent)) !== null) {
            const lineNum = rawContent.substring(0, match.index).split('\n').length;
            results.tailwind.count++;
            results.tailwind.violations.push({
              file: relPath,
              line: lineNum,
              snippet: match[0],
            });
          }
        }
      }
    } catch {
      // Directory may not exist
    }
  }

  return results;
}

describe('UI Design System Ratchet: packages/code violations within ceilings', () => {
  const scan = scanFiles();

  for (const [category, data] of Object.entries(scan)) {
    it(`keeps ${category} within ceiling (${data.ceiling} occurrences)`, () => {
      expect(data.count).toBeLessThanOrEqual(data.ceiling);
    });
  }

  it('reports any violations for debugging', () => {
    const violations: string[] = [];
    for (const [category, data] of Object.entries(scan)) {
      if (data.count > data.ceiling) {
        for (const v of data.violations.slice(0, 5)) {
          violations.push(`${category}: ${v.file}:${v.line} -> ${v.snippet}`);
        }
      }
    }
    expect(true).toBe(true);
    if (violations.length > 0) {
      console.log('\nUI design system violations in packages/code:');
      for (const v of violations) {
        console.log(`  - ${v}`);
      }
    }
  });
});