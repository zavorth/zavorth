import fs from 'node:fs';
import path from 'node:path';
import { discoverDesktopTests } from '../../scripts/inventory-desktop-tests.mjs';
import { runDesktopCanary } from '../../scripts/run-desktop-test-canary.mjs';
import { buildDesktopInventory, loadDesktopCanary } from '../../scripts/test-governance/desktop.mjs';
import { governanceRoot, loadGovernanceValidator } from '../../scripts/test-governance/schemas.mjs';

const validator = loadGovernanceValidator();
const canary = loadDesktopCanary(validator);

describe('desktop test governance', () => {
  it('discovers without executing and builds a validated advisory inventory', () => {
    const calls: unknown[][] = [];
    const spawn = (...args: unknown[]) => {
      calls.push(args);
      return { status: 0, stdout: JSON.stringify([
        path.join(governanceRoot, 'tests/apps/zavorth-desktop/Other.test.ts'),
        ...canary.paths.map((testPath: string) => path.join(governanceRoot, testPath)),
      ]) };
    };
    const files = discoverDesktopTests({ spawn, jestBin: '/jest.js' });
    const inventory = buildDesktopInventory(files, canary, '2026-11-21T12:00:00.000Z');
    expect(calls[0][1]).toEqual(expect.arrayContaining(['--listTests', '--json']));
    expect(calls[0][1]).not.toContain('--runTestsByPath');
    expect(inventory.discoveredCount).toBe(2);
    expect(inventory.missingCanaryPaths).toEqual([]);
    expect(inventory.outsideCanaryPaths).toEqual(['tests/apps/zavorth-desktop/Other.test.ts']);
    expect(inventory.execution).toBe('not-run');
    validator.validate('desktopInventory', inventory);
  });

  it('keeps missing canary paths visible', () => {
    const inventory = buildDesktopInventory([], canary, '2026-11-21T12:00:00.000Z');
    expect(inventory.missingCanaryPaths).toEqual(canary.paths);
  });

  it('runs only the allowlisted canary and emits a complete v2 report', () => {
    const reportPath = path.join('.cache', `desktop-canary-test-${process.pid}`, 'report.json');
    const spawn = (_command: string, args: string[], options: { env: Record<string, string> }) => {
      expect(args).toContain('--runTestsByPath');
      expect(args).toEqual(expect.arrayContaining(canary.paths));
      expect(args.filter((entry) => entry.endsWith('.test.ts'))).toEqual(canary.paths);
      fs.mkdirSync(path.dirname(options.env.ZAVORTH_JEST_FILE_METRICS), { recursive: true });
      fs.writeFileSync(options.env.ZAVORTH_JEST_FILE_METRICS, JSON.stringify({
        schemaVersion: 1,
        kind: 'test-governance.jest-files',
        files: [{
          path: canary.paths[0],
          status: 'passed',
          durationMs: 1000,
          testCounts: { total: 1, passed: 1, failed: 0, pending: 0, todo: 0 },
        }],
      }));
      return { status: 0, signal: null };
    };
    const times = [new Date('2026-11-21T12:00:00.000Z'), new Date('2026-11-21T12:00:01.000Z')];
    const outcome = runDesktopCanary({
      spawn,
      now: () => times.shift() as Date,
      jestBin: '/jest.js',
      reportPath,
    });
    expect(outcome.status).toBe('passed');
    expect(outcome.report.runState).toBe('complete');
    expect(outcome.report.scope.expectedGroupIds).toEqual(['desktop-canary']);
    expect(outcome.report.totalDurationMs).toBe(1000);
    expect(outcome.report.files[0].path).toBe(canary.paths[0]);
    validator.validate('executionReport', outcome.report);
  });

  it('returns a visible advisory failure instead of converting it to passed', () => {
    const outcome = runDesktopCanary({
      spawn: () => ({ status: 1, signal: null }),
      now: (() => {
        const times = [new Date('2026-11-21T12:00:00.000Z'), new Date('2026-11-21T12:00:01.000Z')];
        return () => times.shift() as Date;
      })(),
      jestBin: '/jest.js',
      reportPath: path.join('.cache', `desktop-canary-failure-${process.pid}`, 'report.json'),
    });
    expect(outcome.status).toBe('failed');
    expect(outcome.report.groups[0].status).toBe('failed');
  });
});
