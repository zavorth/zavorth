import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Ratchet test: direct process.env reads must not spread outside config layer in packages/code.
 * Only packages/code/cli/src/config/** may read the process environment; every other
 * layer must receive values through options, constructors, or the config facade.
 *
 * Invariant:
 * "The environment is a config-layer concern — services, CLI, tools, channels
 * and surfaces receive resolved values, never raw process.env. Secrets stay in
 * .env and travel as SecretRef; behavior lives in zavorth.yml. New direct env
 * reads outside config/** fail CI."
 */

// Load ceilings from config file
const ENV_CONFIG = JSON.parse(
  fs.readFileSync(path.join(PROJECT_ROOT, 'config', 'env-boundary-ratchet.json'), 'utf8')
) as { ceilings: Record<string, number>; boundaryPaths: string[] };

const ENV_CEILINGS = ENV_CONFIG.ceilings;
const BOUNDARY_PATHS = ENV_CONFIG.boundaryPaths;

const ENV_READ_PATTERN = /process\.env(?:\.([A-Za-z_$][A-Za-z0-9_$]*)|\[)/g;
const SECRET_PATTERN = /KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|PRIVATE_|CERT|SIGNING/;
const RUNTIME_ALLOWLIST = new Set([
  'NODE_ENV', 'PATH', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA',
  'WINDIR', 'OS', 'PLATFORM', 'PWD', 'SHELL', 'TERM', 'CI', 'TMPDIR',
  'TEMP', 'TMP', 'NUMBER_OF_PROCESSORS', 'COMSPEC', 'PATHEXT',
]);

function classifyVar(name: string | undefined): string {
  if (!name) return 'dynamic';
  if (SECRET_PATTERN.test(name)) return 'secret';
  if (RUNTIME_ALLOWLIST.has(name)) return 'runtime';
  return 'behavioral';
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

  const categories = Object.keys(ENV_CEILINGS);
  const results: Record<string, { category: string; ceiling: number; filesCount: number; violations: Array<{ file: string; line: number; snippet: string }> }> = {};

  for (const category of categories) {
    results[category] = { category, ceiling: ENV_CEILINGS[category], filesCount: 0, violations: [] };
  }

  for (const filePath of files) {
    const relPath = filePath.replace(/\\/g, '/');
    if (BOUNDARY_PATHS.some((prefix) => relPath.startsWith(prefix))) continue;

    const rawContent = fs.readFileSync(path.join(PROJECT_ROOT, filePath), 'utf8');
    const lines = rawContent.split(/\r?\n/);
    const foundCategories = new Set<string>();
    const fileViolations: Array<{ file: string; line: number; snippet: string }> = [];

    lines.forEach((line, idx) => {
      ENV_READ_PATTERN.lastIndex = 0;
      let match;
      while ((match = ENV_READ_PATTERN.exec(line)) !== null) {
        const category = classifyVar(match[1]);
        if (categories.includes(category)) {
          foundCategories.add(category);
          fileViolations.push({ file: relPath, line: idx + 1, snippet: line.trim().slice(0, 100) });
        }
      }
    });

    for (const category of foundCategories) {
      results[category].filesCount++;
      results[category].violations.push(...fileViolations.filter((v) => classifyVarInLine(v.snippet, category)));
    }
  }

  return results;
}

function classifyVarInLine(snippet: string, category: string): boolean {
  ENV_READ_PATTERN.lastIndex = 0;
  let match;
  while ((match = ENV_READ_PATTERN.exec(snippet)) !== null) {
    if (classifyVar(match[1]) === category) return true;
  }
  return false;
}

describe('Env Boundary Ratchet: packages/code direct env reads within ceilings', () => {
  const scan = scanFiles();

  for (const [category, data] of Object.entries(scan)) {
    it(`keeps ${category} env reads within ceiling (${data.ceiling} files)`, () => {
      expect(data.filesCount).toBeLessThanOrEqual(data.ceiling);
    });
  }

  it('reports any violations for debugging', () => {
    const violations: string[] = [];
    for (const [category, data] of Object.entries(scan)) {
      if (data.filesCount > data.ceiling) {
        for (const v of data.violations.slice(0, 5)) {
          violations.push(`${category}: ${v.file}:${v.line} -> ${v.snippet}`);
        }
      }
    }
    expect(true).toBe(true);
    if (violations.length > 0) {
      console.log('\nEnv boundary violations in packages/code:');
      for (const v of violations) {
        console.log(`  - ${v}`);
      }
    }
  });
});