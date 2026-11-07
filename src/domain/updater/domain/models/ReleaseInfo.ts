/**
 * Domain Models & Value Objects for Zavorth Self-Update Subsystem
 */

export interface ReleaseAsset {
  readonly name: string;
  readonly downloadUrl: string;
  readonly sizeBytes: number;
  readonly sha256?: string;
  readonly platform?: 'win32' | 'darwin' | 'linux';
  readonly arch?: 'x64' | 'arm64';
}

export interface ReleaseInfo {
  readonly version: string;
  readonly tagName: string;
  readonly releaseNotes: string;
  readonly publishedAt: string;
  readonly prerelease: boolean;
  readonly assets: readonly ReleaseAsset[];
}

export interface SelfUpdateCheckResult {
  readonly currentVersion: string;
  readonly latestVersion: string;
  readonly updateAvailable: boolean;
  readonly release?: ReleaseInfo;
  readonly targetAsset?: ReleaseAsset;
}

export interface SelfUpdateExecutionOptions {
  readonly checkOnly?: boolean;
  readonly force?: boolean;
  readonly dryRun?: boolean;
  readonly targetTag?: string;
  readonly channel?: 'stable' | 'canary';
  readonly feedUrl?: string;
  readonly binaryPath?: string;
}

export interface SelfUpdateExecutionResult {
  readonly success: boolean;
  readonly applied: boolean;
  readonly rolledBack: boolean;
  readonly previousVersion: string;
  readonly newVersion: string;
  readonly message: string;
  readonly durationMs: number;
  readonly backupPath?: string;
}
