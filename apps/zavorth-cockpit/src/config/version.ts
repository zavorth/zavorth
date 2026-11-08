import { parse as parseSemver, type SemVer } from "semver";
import {
  compareZavorthSemver,
  isZavorthCorrectionSemver,
  normalizeLegacyDotBetaVersion,
} from "../infra/semver.js";

/** Parses stable, prerelease, and legacy dot-beta Zavorth versions. */
function parseZavorthVersion(raw: string | null | undefined): SemVer | null {
  if (!raw) {
    return null;
  }
  const normalized = normalizeLegacyDotBetaVersion(raw.trim());
  return parseSemver(normalized);
}

export function normalizeZavorthVersionBase(raw: string | null | undefined): string | null {
  const parsed = parseZavorthVersion(raw);
  if (!parsed) {
    return null;
  }
  return `${parsed.major}.${parsed.minor}.${parsed.patch}`;
}

export function compareZavorthVersions(
  a: string | null | undefined,
  b: string | null | undefined,
): number | null {
  const parsedA = parseZavorthVersion(a);
  const parsedB = parseZavorthVersion(b);
  if (!parsedA || !parsedB) {
    return null;
  }
  return compareZavorthSemver(parsedA, parsedB);
}

export function shouldWarnOnTouchedVersion(
  current: string | null | undefined,
  touched: string | null | undefined,
): boolean {
  const parsedCurrent = parseZavorthVersion(current);
  const parsedTouched = parseZavorthVersion(touched);
  if (parsedCurrent && parsedTouched && parsedCurrent.compareMain(parsedTouched) === 0) {
    if (parsedTouched.prerelease.length === 0 || isZavorthCorrectionSemver(parsedTouched)) {
      return false;
    }
  }
  return parsedCurrent !== null && parsedTouched !== null
    ? compareZavorthSemver(parsedCurrent, parsedTouched) < 0
    : false;
}
