import path from 'node:path';
import { analyzeDeadCode } from '../../scripts/dead-code-check.js';

const FIXTURE_ROOT = path.resolve(__dirname, '..', '..', 'scripts', '__fixtures__', 'dead-code-check');

const KNOWN_CLEAN = path.join(FIXTURE_ROOT, 'known-clean');
const KNOWN_DEAD = path.join(FIXTURE_ROOT, 'known-dead');

/**
 * `known-clean` carries one deliberate negative control: a genuinely unused external
 * package import. Every assertion below scopes to the shape-import fixture so the control
 * is proven separately instead of masking or polluting the anti-false-positive checks.
 */
const SHAPE_FIXTURE = 'src/package-imports.ts';

type Violation = {
  type: 'unused-export' | 'unreferenced-type' | 'dead-import';
  name: string;
  file: string;
  line: number;
};

function analyze(root: string): Violation[] {
  return analyzeDeadCode({ workspaceRoot: root, threshold: 0, strict: true }).violations;
}

function readLine(root: string, relativePath: string, line: number): string {
  const fs = require('node:fs') as typeof import('node:fs');
  const lines = fs.readFileSync(path.join(root, relativePath), 'utf8').split(/\r?\n/);
  return lines[line - 1] ?? '';
}

describe('dead-code-check known-answer fixtures', () => {
  describe('known-clean', () => {
    const violations = analyze(KNOWN_CLEAN);

    it('reports nothing for a project where every export and import is referenced', () => {
      expect(violations.filter((v) => v.file !== 'src/genuinely-unused-package.ts')).toEqual([]);
    });

    it('has no unused exports outside the deliberate negative control', () => {
      const unusedExports = violations.filter((v) => v.type === 'unused-export');
      expect(unusedExports).toEqual([]);
    });

    it('has no unreferenced types', () => {
      expect(violations.filter((v) => v.type === 'unreferenced-type')).toEqual([]);
    });

    it('has no dead imports except the deliberate negative control', () => {
      const deadImports = violations.filter((v) => v.type === 'dead-import');
      expect(deadImports.map((v) => `${v.name}@${v.file}`)).toEqual([
        'Database@src/genuinely-unused-package.ts',
      ]);
    });

    it('reports nothing at all in the fixture that exercises every import shape', () => {
      expect(violations.filter((v) => v.file === SHAPE_FIXTURE)).toEqual([]);
    });

    it('does not report the historical `abase` false positive', () => {
      // The regex implementation parsed `import type Database from "better-sqlite3"`
      // as importing a symbol named `abase`. No finding may carry that name.
      expect(violations.some((v) => v.name === 'abase')).toBe(false);
    });

    it('does not flag default type imports, default value imports, namespace imports, aliased imports, or dynamic imports', () => {
      const shapeViolations = violations.filter((v) => v.file === SHAPE_FIXTURE);
      expect(shapeViolations).toEqual([]);
      for (const localName of ['Database', 'BetterSqlite3Default', 'namespaceImport', 'renamed']) {
        expect(shapeViolations.some((v) => v.type === 'dead-import' && v.name === localName)).toBe(false);
      }
      expect(violations.some((v) => v.name === 'localTarget')).toBe(false);
    });

    it('does not flag star, namespace, named or type-only re-exports', () => {
      const reexportViolations = violations.filter((v) => v.file === 'src/reexport-barrel.ts');
      expect(reexportViolations).toEqual([]);
    });

    it('does not treat the word `any` in prose or string literals as a finding', () => {
      expect(violations.some((v) => v.file === 'src/prose-not-a-type.ts')).toBe(false);
    });

    it('still reports a genuinely unused external package import', () => {
      const reported = violations.filter((v) => v.file === 'src/genuinely-unused-package.ts');
      expect(reported).toHaveLength(1);
      expect(reported[0].type).toBe('dead-import');
    });

    it('reports the genuinely unused import at its real declaration line', () => {
      const reported = violations.find((v) => v.file === 'src/genuinely-unused-package.ts');
      expect(reported).toBeDefined();
      const declaration = readLine(KNOWN_CLEAN, reported!.file, reported!.line);
      expect(declaration).toMatch(/^import Database from 'better-sqlite3';$/);
    });
  });

  describe('known-dead', () => {
    const violations = analyze(KNOWN_DEAD);

    it('flags exactly the deliberately unreferenced export, function and type', () => {
      const summary = violations
        .map((v) => `${v.type}:${v.name}`)
        .sort();
      expect(summary).toEqual([
        'unreferenced-type:SecondShape',
        'unused-export:secondFn',
        'unused-export:usedFn',
      ]);
    });

    it('reports no dead imports, because every import in the fixture is used', () => {
      expect(violations.filter((v) => v.type === 'dead-import')).toEqual([]);
    });

    it('does not flag the referenced export, function or type', () => {
      const names = violations.map((v) => v.name);
      expect(names).not.toContain('FIRST');
      expect(names).not.toContain('firstFn');
      expect(names).not.toContain('FirstShape');
    });

    it('points each finding at the real declaration line', () => {
      for (const violation of violations) {
        const declaration = readLine(KNOWN_DEAD, violation.file, violation.line);
        expect(declaration).toContain(violation.name);
      }
    });

    it('points the unreferenced type at the interface declaration', () => {
      const typeViolation = violations.find((v) => v.type === 'unreferenced-type');
      expect(readLine(KNOWN_DEAD, typeViolation!.file, typeViolation!.line))
        .toMatch(/^export interface SecondShape \{$/);
    });
  });

  describe('fixture isolation', () => {
    it('does not reach the production src/ tree from a fixture root', () => {
      const files = analyze(KNOWN_CLEAN).map((v) => v.file);
      expect(files.every((file) => file.startsWith('src/'))).toBe(true);
      expect(files).not.toContain('src/observability/ArchitectureDependencyGraphService.ts');
    });
  });
});