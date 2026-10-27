import { execSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

describe('UI Design System Ratchet Guard', () => {
  it('passes architectural ratchet checks without violations exceeding ceilings', () => {
    const stdout = execSync(
      'node scripts/guard-ui-design-system.mjs --json',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    );

    const report = JSON.parse(stdout);
    expect(report.passed).toBe(true);
    expect(report.failureDetails).toEqual([]);

    expect(report.scan.emoji.count).toBeLessThanOrEqual(report.scan.emoji.ceiling);
    expect(report.scan.svg.count).toBeLessThanOrEqual(report.scan.svg.ceiling);
    expect(report.scan.style.count).toBeLessThanOrEqual(report.scan.style.ceiling);
    expect(report.scan.tailwind.count).toBeLessThanOrEqual(report.scan.tailwind.ceiling);
  });
});
