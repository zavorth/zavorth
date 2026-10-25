import { execSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Ratchet test: i18n catalog data files must live in src/i18n/catalogs/,
 * never in src/services/localization/catalogs/. Catalogs are translation
 * DATA consumed by the i18n infrastructure, not application services.
 *
 * If this test fails, someone placed catalog data back inside services.
 * The fix is to move the data to src/i18n/catalogs/ and update imports.
 */
describe('DDD: i18n catalogs live in the i18n shared kernel', () => {
  it('never places catalog data files inside src/services/', () => {
    const tracked = execSync(
      'git ls-files -- "src/services/localization/catalogs/"',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    ).trim();
    expect(tracked).toBe('');
  });

  it('never places locale contract files inside src/services/', () => {
    const tracked = execSync(
      'git ls-files -- "src/services/localization/contracts/"',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    ).trim();
    expect(tracked).toBe('');
  });

  it('keeps the i18n catalogs in src/i18n/catalogs/', () => {
    const tracked = execSync(
      'git ls-files -- "src/i18n/catalogs/"',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    ).trim();
    const count = tracked.split('\n').filter(Boolean).length;
    expect(count).toBeGreaterThanOrEqual(149);
  });

  it('keeps locale contracts in src/i18n/contracts/', () => {
    const expected = [
      'src/i18n/contracts/localeCoreContracts.ts',
      'src/i18n/contracts/localeServicesContracts.ts',
      'src/i18n/contracts/localeSurfaceContracts.ts',
    ];
    for (const file of expected) {
      const tracked = execSync(
        `git ls-files -- "${file}"`,
        { cwd: PROJECT_ROOT, encoding: 'utf8' },
      ).trim();
      expect(tracked.length).toBeGreaterThan(0);
    }
  });

  it('keeps only application services in src/services/localization/', () => {
    const tracked = execSync(
      'git ls-files -- "src/services/localization/"',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    ).trim();
    const files = tracked.split('\n').filter(Boolean);
    const dataFiles = files.filter((f) => f.match(/\/catalogs\//));
    expect(dataFiles).toEqual([]);
    expect(files.length).toBeGreaterThan(0);
    expect(files.length).toBeLessThanOrEqual(30);
  });
});
