import { SemverComparator } from '../../../../../src/domain/updater/domain/services/SemverComparator';

describe('SemverComparator', () => {
  it('parses valid semantic version strings', () => {
    const parsed = SemverComparator.parse('v2.1.4');
    expect(parsed).toEqual({
      major: 2,
      minor: 1,
      patch: 4,
      prerelease: undefined,
    });
  });

  it('parses prerelease tags correctly', () => {
    const parsed = SemverComparator.parse('2.0.1-canary.3');
    expect(parsed).toEqual({
      major: 2,
      minor: 0,
      patch: 1,
      prerelease: 'canary.3',
    });
  });

  it('returns null on invalid version strings', () => {
    expect(SemverComparator.parse('invalid')).toBeNull();
    expect(SemverComparator.parse('1.0')).toBeNull();
    expect(SemverComparator.parse('')).toBeNull();
  });

  it('compares versions by major, minor, patch', () => {
    expect(SemverComparator.compare('2.0.1', '2.0.0')).toBeGreaterThan(0);
    expect(SemverComparator.compare('2.1.0', '2.0.9')).toBeGreaterThan(0);
    expect(SemverComparator.compare('3.0.0', '2.9.9')).toBeGreaterThan(0);
    expect(SemverComparator.compare('2.0.0', '2.0.0')).toBe(0);
    expect(SemverComparator.compare('1.9.9', '2.0.0')).toBeLessThan(0);
  });

  it('prefers stable versions over prereleases with same base', () => {
    expect(SemverComparator.compare('2.0.0', '2.0.0-beta.1')).toBeGreaterThan(0);
    expect(SemverComparator.compare('2.0.0-beta.1', '2.0.0')).toBeLessThan(0);
  });

  it('identifies if candidate version is newer', () => {
    expect(SemverComparator.isNewer('2.0.1', '2.0.0')).toBe(true);
    expect(SemverComparator.isNewer('2.0.0', '2.0.1')).toBe(false);
    expect(SemverComparator.isNewer('2.0.0', '2.0.0')).toBe(false);
  });
});
