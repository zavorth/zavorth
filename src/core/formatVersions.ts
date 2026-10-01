/**
 * Single source of truth for persisted/emitted format versions.
 * Bumping a value here forces every derived consumer (types included) to be
 * updated in the same change; scripts/verify-format-versions.ts guards drift.
 */
export const FORMAT_VERSIONS = {
  'session-persistence': 3,
  'session-recorder': 2,
  'external-agent-capability-import-receipt': 1,
} as const;

export type FormatVersionName = keyof typeof FORMAT_VERSIONS;

export function assertFormatVersion(format: FormatVersionName, version: number): void {
  const expected = FORMAT_VERSIONS[format];
  if (version !== expected) {
    throw new Error(
      `Format "${format}" version mismatch: found ${version}, expected ${expected}. ` +
        'Migrate the persisted data before bumping FORMAT_VERSIONS.',
    );
  }
}
