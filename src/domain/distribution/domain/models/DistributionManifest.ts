/**
 * Distribution Manifest Models
 *
 * Defines the schema and verification results for standalone release packages.
 */

export interface DistributionFileEntry {
  readonly name: string;
  readonly size: number;
  readonly sha256: string;
}

export interface DistributionManifest {
  readonly version: string;
  readonly buildTimestamp: string;
  readonly platform: string;
  readonly arch: string;
  readonly files: readonly DistributionFileEntry[];
}

export interface DistributionVerificationResult {
  readonly valid: boolean;
  readonly missingFiles: readonly string[];
  readonly corruptedFiles: readonly string[];
  readonly details: readonly string[];
}
