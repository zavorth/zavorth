import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Ratchet test: vendor-specific literals must not leak outside adapter boundaries in packages/code.
 * Core is provider-agnostic and channel-agnostic — vendor-specific literals
 * belong in adapter/plugin/channel boundaries.
 *
 * If this test fails, someone added a vendor literal outside adapter boundaries.
 * The fix is to register capabilities via the SDK instead.
 */

// Load ceilings from config file
const AGNOSTIC_CONFIG = JSON.parse(
  fs.readFileSync(path.join(PROJECT_ROOT, 'config', 'agnostic-ratchet.json'), 'utf8')
) as { ceilings: Record<string, number>; adapterBoundaries: string[]; catalogDataPatterns: string[] };

const VENDOR_CEILINGS = AGNOSTIC_CONFIG.ceilings;
const ADAPTER_BOUNDARIES = AGNOSTIC_CONFIG.adapterBoundaries;
const CATALOG_DATA_PATTERNS = AGNOSTIC_CONFIG.catalogDataPatterns;

function isAdapterOrCatalog(relPath: string): boolean {
  for (const boundary of ADAPTER_BOUNDARIES) {
    if (relPath.startsWith(boundary)) return true;
  }
  for (const pattern of CATALOG_DATA_PATTERNS) {
    if (relPath.includes(pattern) || relPath.endsWith(pattern)) return true;
  }
  return false;
}

function scanFiles() {
  const tracked = execSync(
    'git ls-files -- "packages/code/cli/src/*.ts" "packages/code/cli/src/**/*.ts"',
    { cwd: PROJECT_ROOT, encoding: 'utf8' },
  ).trim();

  const files = tracked
    .split('\n')
    .filter(Boolean)
    .filter((f) => !f.includes('.test.') && !f.includes('.spec.') && !f.includes('.mock.'));

  const results: Record<string, { vendor: string; ceiling: number; filesCount: number; occurrencesCount: number; violations: Array<{ file: string; line: number; snippet: string }> }> = {};

  for (const [vendor, ceiling] of Object.entries(VENDOR_CEILINGS)) {
    results[vendor] = { vendor, ceiling, filesCount: 0, occurrencesCount: 0, violations: [] };
  }

  const vendorRegexes: Record<string, { literal: RegExp; word: RegExp }> = {};
  for (const vendor of Object.keys(VENDOR_CEILINGS)) {
    vendorRegexes[vendor] = {
      literal: new RegExp(`['"\`]${vendor}['"\`]`, 'gi'),
      word: new RegExp(`\\b${vendor}\\b`, 'gi'),
    };
  }

  for (const filePath of files) {
    const relPath = filePath.replace(/\\/g, '/');
    if (isAdapterOrCatalog(relPath)) continue;

    const rawContent = fs.readFileSync(path.join(PROJECT_ROOT, filePath), 'utf8');
    const content = rawContent.replace(/(['"`])\s*\+\s*(['"`])/g, '');
    const lines = content.split(/\r?\n/);

    for (const vendor of Object.keys(VENDOR_CEILINGS)) {
      const { literal } = vendorRegexes[vendor];
      const literalMatches = content.match(literal);

      if (literalMatches && literalMatches.length > 0) {
        results[vendor].filesCount++;
        results[vendor].occurrencesCount += literalMatches.length;

        lines.forEach((line, idx) => {
          if (literal.test(line)) {
            literal.lastIndex = 0;
            results[vendor].violations.push({
              file: relPath,
              line: idx + 1,
              snippet: line.trim().slice(0, 100),
            });
          }
          literal.lastIndex = 0;
        });
      }
    }
  }

  return results;
}

describe('Agnostic Ratchet: packages/code vendor literals within ceilings', () => {
  const scan = scanFiles();

  for (const [vendor, data] of Object.entries(scan)) {
    it(`keeps ${vendor} within ceiling (${data.ceiling} files)`, () => {
      expect(data.filesCount).toBeLessThanOrEqual(data.ceiling);
    });
  }

  it('reports any violations for debugging', () => {
    const violations: string[] = [];
    for (const [vendor, data] of Object.entries(scan)) {
      if (data.filesCount > data.ceiling) {
        for (const v of data.violations.slice(0, 5)) {
          violations.push(`${vendor}: ${v.file}:${v.line} -> ${v.snippet}`);
        }
      }
    }
    // This test always passes but logs violations for visibility
    expect(true).toBe(true);
    if (violations.length > 0) {
      console.log('\nAgnostic ratchet violations in packages/code:');
      for (const v of violations) {
        console.log(`  - ${v}`);
      }
    }
  });
});