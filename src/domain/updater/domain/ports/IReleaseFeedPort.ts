/**
 * Release Feed Port (Hexagonal Architecture)
 *
 * Defines the contract to retrieve releases and assets from any feed provider
 * (e.g. GitHub Releases, self-hosted S3/MinIO bucket, enterprise endpoint).
 */

import type { ReleaseAsset, ReleaseInfo } from '../models/ReleaseInfo.js';

export interface ReleaseFeedFilter {
  readonly channel?: 'stable' | 'canary';
  readonly targetTag?: string;
}

export interface IReleaseFeedPort {
  /**
   * Fetches the latest available release adhering to filter options.
   */
  getLatestRelease(filter?: ReleaseFeedFilter): Promise<ReleaseInfo | null>;

  /**
   * Downloads an asset to destination path, verifying integrity against expected SHA256 if available.
   */
  downloadAsset(asset: ReleaseAsset, destinationPath: string): Promise<{ downloadedBytes: number; sha256: string }>;

  /**
   * Discovers the best matching binary asset for the specified host platform and architecture.
   */
  resolvePlatformAsset(
    release: ReleaseInfo,
    platform: 'win32' | 'darwin' | 'linux',
    arch: 'x64' | 'arm64',
  ): ReleaseAsset | null;
}
