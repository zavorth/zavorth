import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  getSelectionError,
  inspectTarget,
  inspectTargets,
  resolveTargetExecution,
} from '../../scripts/run-app-tests.mjs';

const vitestTarget = {
  id: 'example',
  label: 'Example Vitest app',
  cwd: 'apps/example',
  configFile: 'vitest.config.ts',
  testScript: 'test',
  runner: 'npm',
  requiredPaths: ['test/vitest'],
};

function writeFixtureFile(root: string, relativePath: string, contents = '') {
  const filePath = path.join(root, relativePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

function createTargetFiles(root: string, includeRequiredPaths = true) {
  writeFixtureFile(
    root,
    'apps/example/package.json',
    JSON.stringify({ scripts: { test: 'vitest run' } }),
  );
  writeFixtureFile(root, 'apps/example/vitest.config.ts');
  if (includeRequiredPaths) {
    writeFixtureFile(root, 'apps/example/test/vitest/vitest.config.ts');
  }
}

describe('app test runner', () => {
  let fixtureRoot: string;

  beforeEach(() => {
    fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-app-tests-'));
  });

  afterEach(() => {
    fs.rmSync(fixtureRoot, { recursive: true, force: true });
  });

  describe('inspectTarget', () => {
    it('accepts a target with its local test dependencies installed', () => {
      createTargetFiles(fixtureRoot);
      writeFixtureFile(fixtureRoot, 'apps/example/node_modules/.bin/vitest');

      expect(inspectTarget(vitestTarget, fixtureRoot)).toMatchObject({ runnable: true });
    });

    it('accepts a target using the root-hoisted Vitest binary', () => {
      createTargetFiles(fixtureRoot);
      writeFixtureFile(fixtureRoot, 'node_modules/.bin/vitest');

      expect(inspectTarget(vitestTarget, fixtureRoot)).toMatchObject({ runnable: true });
    });

    it('reports a missing test script before checking the remaining prerequisites', () => {
      writeFixtureFile(fixtureRoot, 'apps/example/package.json', JSON.stringify({ scripts: {} }));

      expect(inspectTarget(vitestTarget, fixtureRoot)).toMatchObject({
        runnable: false,
        reason: 'no "test" script in apps/example/package.json',
      });
    });

    it('reports missing required project-matrix paths', () => {
      createTargetFiles(fixtureRoot, false);
      writeFixtureFile(fixtureRoot, 'apps/example/node_modules/.bin/vitest');

      expect(inspectTarget(vitestTarget, fixtureRoot)).toMatchObject({
        runnable: false,
        reason: 'missing test/vitest/ (Vitest project matrix cannot load)',
      });
    });

    it('reports missing local and root-hoisted Vitest binaries', () => {
      createTargetFiles(fixtureRoot);

      expect(inspectTarget(vitestTarget, fixtureRoot)).toMatchObject({
        runnable: false,
        reason: 'vitest not installed (run npm install in this app)',
      });
    });

    it('inspects a collection with the same fixture root for every target', () => {
      createTargetFiles(fixtureRoot);
      writeFixtureFile(fixtureRoot, 'apps/example/node_modules/.bin/vitest');

      expect(inspectTargets([vitestTarget], fixtureRoot)).toEqual([
        expect.objectContaining({ id: 'example', runnable: true }),
      ]);
    });
  });

  describe('resolveTargetExecution', () => {
    it('runs an npm target from its own directory without a duplicate prefix', () => {
      const execution = resolveTargetExecution(vitestTarget);

      expect(execution.command).toBe('npm');
      expect(execution.args).toEqual(['run', 'test']);
      expect(execution.cwd).toBe(path.resolve(__dirname, '..', '..', vitestTarget.cwd));
    });

    it('runs a Bun target from its own directory', () => {
      const target = { ...vitestTarget, cwd: 'packages/example', runner: 'bun' };
      const execution = resolveTargetExecution(target);

      expect(execution.command).toBe('bun');
      expect(execution.args).toEqual(['test']);
      expect(execution.cwd).toBe(path.resolve(__dirname, '..', '..', target.cwd));
    });
  });

  describe('getSelectionError', () => {
    it('rejects an unknown explicitly requested target', () => {
      const error = getSelectionError([], 'missing', [{ id: 'desktop-legacy' }]);

      expect(error).toContain('Unknown app: missing');
      expect(error).toContain('desktop-legacy');
    });

    it('rejects a blocked explicitly requested target', () => {
      const selected = [{ id: 'cockpit', runnable: false, reason: 'missing test/vitest/' }];

      expect(getSelectionError(selected, 'cockpit')).toBe(
        'App "cockpit" is not runnable: missing test/vitest/',
      );
    });

    it('allows blocked targets to be skipped during an unrestricted run', () => {
      const selected = [{ id: 'cockpit', runnable: false, reason: 'missing test/vitest/' }];

      expect(getSelectionError(selected, null)).toBeNull();
    });
  });
});
