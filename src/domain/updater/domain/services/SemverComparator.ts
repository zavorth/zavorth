/**
 * Pure Domain Service: Semantic Versioning Comparator
 */

export interface ParsedSemver {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease?: string;
}

export class SemverComparator {
  public static parse(version: string): ParsedSemver | null {
    const cleaned = String(version || '').trim().replace(/^v/i, '');
    const [mainPart, ...preParts] = cleaned.split('-');
    const pre = preParts.length > 0 ? preParts.join('-') : undefined;

    const segments = mainPart.split('.').map((s) => Number.parseInt(s, 10));
    if (segments.length < 3 || segments.some((n) => Number.isNaN(n))) {
      return null;
    }

    return {
      major: segments[0],
      minor: segments[1],
      patch: segments[2],
      prerelease: pre,
    };
  }

  /**
   * Compares two semantic version strings.
   * Returns:
   *  - positive number if v1 > v2
   *  - negative number if v1 < v2
   *  - 0 if v1 === v2
   */
  public static compare(v1: string, v2: string): number {
    const p1 = this.parse(v1);
    const p2 = this.parse(v2);

    if (!p1 && !p2) return 0;
    if (!p1) return -1;
    if (!p2) return 1;

    if (p1.major !== p2.major) return p1.major - p2.major;
    if (p1.minor !== p2.minor) return p1.minor - p2.minor;
    if (p1.patch !== p2.patch) return p1.patch - p2.patch;

    // A version without a prerelease tag has higher precedence than one with one
    if (!p1.prerelease && p2.prerelease) return 1;
    if (p1.prerelease && !p2.prerelease) return -1;
    if (p1.prerelease && p2.prerelease) {
      return p1.prerelease.localeCompare(p2.prerelease);
    }

    return 0;
  }

  public static isNewer(candidate: string, current: string): boolean {
    return this.compare(candidate, current) > 0;
  }
}
