import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { UpdateChannel } from './CockpitUpdateAdapter.js';
import { logger } from '../../../../logger.js';

const execFileAsync = promisify(execFile);

export interface CanonicalCockpitUpdateRunnerOptions {
  readonly zavorthHome?: string;
  readonly repoRoot?: string;
  readonly packageJsonPath?: string;
  readonly handoffRunner?: (input: {
    readonly channel: UpdateChannel;
    readonly targetVersion: string;
    readonly installRoot: string;
    readonly stagedArtifactPath: string;
    readonly artifactSha256: string;
    readonly sentinelPath: string;
  }) => Promise<{ readonly ok: boolean; readonly message?: string; readonly pid?: number }>;
}

export interface CanonicalCockpitUpdateOwners {
  readonly canRunUpdate: () => {
    readonly allowed: boolean;
    readonly code?: string;
    readonly message?: string;
  };
  readonly checkLatestRelease: (channel: UpdateChannel) => Promise<{
    readonly latestVersion: string;
    readonly updateAvailable: boolean;
    readonly notes?: string;
  }>;
  readonly executeUpdate: (
    channel: UpdateChannel,
    targetVersion: string,
  ) => Promise<{
    readonly ok: boolean;
    readonly code?: string;
    readonly message: string;
    readonly installedVersion?: string;
  }>;
}

interface UpdateFeedChannelEntry {
  readonly version?: unknown;
  readonly notes?: unknown;
  readonly artifactPath?: unknown;
  readonly artifactFile?: unknown;
  readonly artifactUrl?: unknown;
  readonly sha256?: unknown;
}

function isTruthyFlag(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

function compareSemver(a: string, b: string): number {
  const parse = (raw: string): number[] =>
    raw
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((part) => Number.parseInt(part, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function readCurrentPackageVersion(packageJsonPath?: string, repoRoot?: string): string {
  const candidates = [
    ...(packageJsonPath ? [packageJsonPath] : []),
    ...(repoRoot ? [path.join(repoRoot, 'package.json')] : []),
    path.join(process.cwd(), 'package.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as { version?: unknown };
        if (typeof parsed.version === 'string' && parsed.version.trim()) {
          return parsed.version.trim();
        }
      }
    } catch (error) { logger.debug('Ignore malformed package manifest candidate and try fallback.', error); }
  }
  return '2.0.0';
}

function writeJsonAtomically(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readUpdateFeed(zavorthHome: string): Promise<Record<string, unknown> | null> {
  const feedFile =
    process.env.ZAVORTH_UPDATE_FEED_FILE?.trim() || path.join(zavorthHome, 'update-feed.json');
  if (feedFile && fs.existsSync(feedFile)) {
    try {
      return Promise.resolve(JSON.parse(fs.readFileSync(feedFile, 'utf8')) as Record<string, unknown>);
    } catch (error) {
      return Promise.reject(
        new Error(
          `Update feed file unreadable: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
    }
  }
  const feedUrl = process.env.ZAVORTH_UPDATE_FEED_URL?.trim();
  if (feedUrl) {
    const parsed = new URL(feedUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return Promise.reject(new Error('Update feed URL must use https: or http:.'));
    }
    return fetch(feedUrl, { headers: { Accept: 'application/json' } }).then(async (response) => {
      if (!response.ok) {
        throw new Error(`Update feed returned HTTP ${response.status}`);
      }
      return (await response.json()) as Record<string, unknown>;
    });
  }
  return Promise.resolve(null);
}

function readChannelEntry(
  feedData: Record<string, unknown> | null,
  channel: UpdateChannel,
): UpdateFeedChannelEntry | undefined {
  if (!feedData) return undefined;
  const direct = feedData[channel];
  if (direct && typeof direct === 'object') {
    return direct as UpdateFeedChannelEntry;
  }
  const channels = feedData.channels;
  if (channels && typeof channels === 'object') {
    const nested = (channels as Record<string, unknown>)[channel];
    if (nested && typeof nested === 'object') {
      return nested as UpdateFeedChannelEntry;
    }
  }
  return undefined;
}

function readInstalledReleaseVersion(zavorthHome: string, fallbackVersion: string): string {
  const activeReleasePath = path.join(zavorthHome, 'current-release.json');
  try {
    if (fs.existsSync(activeReleasePath)) {
      const parsed = JSON.parse(fs.readFileSync(activeReleasePath, 'utf8')) as { version?: unknown };
      if (typeof parsed.version === 'string' && parsed.version.trim()) {
        return parsed.version.trim();
      }
    }
  } catch (error) { logger.debug('Ignore malformed isolated active release pointer and keep package manifest version.', error); }
  return fallbackVersion;
}

/**
 * Builds production-safe update release checking, admission policy, SHA-256
 * artifact verification, isolated installation, handoff, and restart sentinels
 * under ZAVORTH_HOME without mutating dev repo files.
 */
export function createCanonicalCockpitUpdateRunner(
  options: CanonicalCockpitUpdateRunnerOptions = {},
): CanonicalCockpitUpdateOwners {
  const resolveHome = (): string =>
    options.zavorthHome?.trim() ||
    process.env.ZAVORTH_HOME?.trim() ||
    path.join(os.homedir(), '.zavorth');

  const canRunUpdate = (): {
    readonly allowed: boolean;
    readonly code?: string;
    readonly message?: string;
  } => {
    if (isTruthyFlag(process.env.ZAVORTH_NO_RESPAWN)) {
      return {
        allowed: false,
        code: 'update_admission_denied',
        message: 'Gateway cannot restart/update because ZAVORTH_NO_RESPAWN is enabled.',
      };
    }
    if (process.env.ZAVORTH_UPDATE_ADMISSION?.trim().toLowerCase() === 'deny') {
      return {
        allowed: false,
        code: 'update_admission_denied',
        message: 'Update execution is disabled by ZAVORTH_UPDATE_ADMISSION policy.',
      };
    }
    return { allowed: true };
  };

  const checkLatestRelease = async (
    channel: UpdateChannel,
  ): Promise<{
    readonly latestVersion: string;
    readonly updateAvailable: boolean;
    readonly notes?: string;
  }> => {
    const zavorthHome = resolveHome();
    const pkgVersion = readCurrentPackageVersion(options.packageJsonPath, options.repoRoot);
    const currentVersion = readInstalledReleaseVersion(zavorthHome, pkgVersion);
    const feedData = await readUpdateFeed(zavorthHome);
    const channelRecord = readChannelEntry(feedData, channel);
    const latestVersion =
      typeof channelRecord?.version === 'string' && channelRecord.version.trim()
        ? channelRecord.version.trim()
        : currentVersion;
    const notes =
      typeof channelRecord?.notes === 'string' && channelRecord.notes.trim()
        ? channelRecord.notes.trim()
        : undefined;

    return {
      latestVersion,
      updateAvailable: compareSemver(latestVersion, currentVersion) > 0,
      ...(notes ? { notes } : {}),
    };
  };

  const executeUpdate = async (
    channel: UpdateChannel,
    targetVersion: string,
  ): Promise<{
    readonly ok: boolean;
    readonly code?: string;
    readonly message: string;
    readonly installedVersion?: string;
  }> => {
    const admission = canRunUpdate();
    if (!admission.allowed) {
      return {
        ok: false,
        code: admission.code ?? 'update_admission_denied',
        message: admission.message ?? 'Update execution denied by gateway policy.',
      };
    }

    const safeChannel = channel.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeVersion = targetVersion.trim().replace(/[^a-zA-Z0-9._+-]/g, '');
    if (!safeChannel || !safeVersion) {
      return {
        ok: false,
        code: 'invalid_params',
        message: 'Target update channel and version must be non-empty.',
      };
    }

    const zavorthHome = resolveHome();
    const pkgVersion = readCurrentPackageVersion(options.packageJsonPath, options.repoRoot);
    const previousVersion = readInstalledReleaseVersion(zavorthHome, pkgVersion);

    let feedEntry: UpdateFeedChannelEntry | undefined;
    try {
      feedEntry = readChannelEntry(await readUpdateFeed(zavorthHome), channel);
    } catch (error) {
      return {
        ok: false,
        code: 'update_feed_unreadable',
        message: error instanceof Error ? error.message : 'Unable to read update feed.',
      };
    }

    const artifactFile =
      process.env.ZAVORTH_UPDATE_ARTIFACT_FILE?.trim() ||
      (typeof feedEntry?.artifactPath === 'string' ? feedEntry.artifactPath.trim() : '') ||
      (typeof feedEntry?.artifactFile === 'string' ? feedEntry.artifactFile.trim() : '');
    const artifactUrl =
      process.env.ZAVORTH_UPDATE_ARTIFACT_URL?.trim() ||
      (typeof feedEntry?.artifactUrl === 'string' ? feedEntry.artifactUrl.trim() : '');
    const expectedShaRaw = (
      process.env.ZAVORTH_UPDATE_ARTIFACT_SHA256?.trim() ||
      (typeof feedEntry?.sha256 === 'string' ? feedEntry.sha256.trim() : '')
    ).toLowerCase();

    if (!artifactFile && !artifactUrl) {
      return {
        ok: false,
        code: 'update_artifact_missing',
        message: 'No release artifact source is configured for update installation.',
      };
    }
    if (!/^[a-f0-9]{64}$/.test(expectedShaRaw)) {
      return {
        ok: false,
        code: 'update_checksum_missing',
        message: 'Expected SHA-256 digest (64 hex chars) is required to verify the release artifact.',
      };
    }

    let artifactBytes: Buffer;
    let artifactOrigin: string;
    if (artifactFile) {
      const resolvedArtifactPath = path.resolve(artifactFile);
      if (!fs.existsSync(resolvedArtifactPath)) {
        return {
          ok: false,
          code: 'update_artifact_not_found',
          message: `Configured release artifact does not exist: ${resolvedArtifactPath}`,
        };
      }
      const stat = fs.statSync(resolvedArtifactPath);
      if (!stat.isFile()) {
        return {
          ok: false,
          code: 'update_artifact_invalid',
          message: `Configured release artifact is not a regular file: ${resolvedArtifactPath}`,
        };
      }
      artifactBytes = fs.readFileSync(resolvedArtifactPath);
      artifactOrigin = resolvedArtifactPath;
    } else {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(artifactUrl);
      } catch {
        return {
          ok: false,
          code: 'update_artifact_invalid',
          message: 'Configured release artifact URL is invalid.',
        };
      }
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return {
          ok: false,
          code: 'update_artifact_invalid',
          message: 'Configured release artifact URL must use https: or http:.',
        };
      }
      try {
        const res = await fetch(parsedUrl);
        if (!res.ok) {
          return {
            ok: false,
            code: 'update_artifact_download_failed',
            message: `Release artifact download returned HTTP ${res.status}.`,
          };
        }
        artifactBytes = Buffer.from(await res.arrayBuffer());
        artifactOrigin = parsedUrl.toString();
      } catch (error) {
        return {
          ok: false,
          code: 'update_artifact_download_failed',
          message:
            error instanceof Error ? error.message : 'Release artifact download failed unexpectedly.',
        };
      }
    }

    if (artifactBytes.byteLength === 0) {
      return {
        ok: false,
        code: 'update_artifact_invalid',
        message: 'Release artifact payload is empty.',
      };
    }

    const actualSha = crypto.createHash('sha256').update(artifactBytes).digest('hex');
    const actualBuf = Buffer.from(actualSha, 'hex');
    const expectedBuf = Buffer.from(expectedShaRaw, 'hex');
    if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      return {
        ok: false,
        code: 'update_checksum_mismatch',
        message: `Release artifact SHA-256 verification failed (expected ${expectedShaRaw}, got ${actualSha}).`,
      };
    }

    const stageDir = path.join(zavorthHome, 'update-staging', safeChannel, safeVersion);
    const installDir = path.join(zavorthHome, 'update-installs', safeChannel, safeVersion);
    fs.mkdirSync(stageDir, { recursive: true });
    fs.mkdirSync(installDir, { recursive: true });

    const stagedArtifactPath = path.join(stageDir, 'artifact.bin');
    const stagedTmpPath = `${stagedArtifactPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(stagedTmpPath, artifactBytes);
    fs.renameSync(stagedTmpPath, stagedArtifactPath);

    const verifiedStagedSha = crypto
      .createHash('sha256')
      .update(fs.readFileSync(stagedArtifactPath))
      .digest('hex');
    if (verifiedStagedSha !== expectedShaRaw) {
      return {
        ok: false,
        code: 'update_checksum_mismatch',
        message: 'Staged release artifact checksum re-verification failed.',
      };
    }

    const installedArtifactPath = path.join(installDir, 'artifact.bin');
    const installTmpPath = `${installedArtifactPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(installTmpPath, artifactBytes);
    fs.renameSync(installTmpPath, installedArtifactPath);

    const appliedAt = new Date().toISOString();
    const handoffId = `handoff-${crypto.randomUUID()}`;
    const restartSentinelPath = path.join(zavorthHome, 'update-restart-sentinel.json');
    const handoffCmd = process.env.ZAVORTH_UPDATE_HANDOFF_CMD?.trim();

    let handoffDetails: { readonly mode: string; readonly pid?: number; readonly message?: string } = {
      mode: 'isolated-install-root',
    };

    if (options.handoffRunner) {
      const outcome = await options.handoffRunner({
        channel,
        targetVersion: safeVersion,
        installRoot: installDir,
        stagedArtifactPath,
        artifactSha256: verifiedStagedSha,
        sentinelPath: restartSentinelPath,
      });
      if (!outcome.ok) {
        return {
          ok: false,
          code: 'update_handoff_failed',
          message: outcome.message || 'Configured update handoff runner failed.',
        };
      }
      handoffDetails = {
        mode: 'custom-handoff-runner',
        ...(outcome.pid ? { pid: outcome.pid } : {}),
        ...(outcome.message ? { message: outcome.message } : {}),
      };
    } else if (handoffCmd) {
      try {
        const { stdout } = await execFileAsync(
          handoffCmd,
          [installDir, stagedArtifactPath, safeVersion, safeChannel, verifiedStagedSha],
          {
            env: {
              ...process.env,
              ZAVORTH_HOME: zavorthHome,
              ZAVORTH_UPDATE_INSTALL_ROOT: installDir,
              ZAVORTH_UPDATE_ARTIFACT_STAGED: stagedArtifactPath,
              ZAVORTH_UPDATE_TARGET_VERSION: safeVersion,
              ZAVORTH_UPDATE_TARGET_CHANNEL: safeChannel,
              ZAVORTH_UPDATE_ARTIFACT_SHA256: verifiedStagedSha,
            },
            timeout: 30_000,
          },
        );
        handoffDetails = {
          mode: 'external-handoff-command',
          message: String(stdout || '').trim() || 'Handoff command exited cleanly.',
        };
      } catch (error) {
        return {
          ok: false,
          code: 'update_handoff_failed',
          message: `Update handoff command failed: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
    }

    const installMetadataPath = path.join(installDir, 'install-metadata.json');
    writeJsonAtomically(installMetadataPath, {
      channel: safeChannel,
      previousVersion,
      targetVersion: safeVersion,
      artifactOrigin,
      artifactSha256: verifiedStagedSha,
      artifactBytes: artifactBytes.byteLength,
      stagedArtifactPath,
      installedArtifactPath,
      handoffId,
      handoff: handoffDetails,
      installedAt: appliedAt,
      workspaceIsolated: true,
    });

    writeJsonAtomically(restartSentinelPath, {
      handoffId,
      phase: 'ready-for-restart',
      channel: safeChannel,
      beforeVersion: previousVersion,
      targetVersion: safeVersion,
      artifactSha256: verifiedStagedSha,
      artifactBytes: artifactBytes.byteLength,
      installRoot: installDir,
      installedArtifactPath,
      restartRequired: true,
      createdAt: appliedAt,
    });

    const activeReleasePath = path.join(zavorthHome, 'current-release.json');
    writeJsonAtomically(activeReleasePath, {
      channel: safeChannel,
      version: safeVersion,
      previousVersion,
      artifactSha256: verifiedStagedSha,
      artifactBytes: artifactBytes.byteLength,
      installRoot: installDir,
      installedArtifactPath,
      activatedAt: appliedAt,
    });

    const sentinelPath = path.join(zavorthHome, 'last-applied-update.json');
    writeJsonAtomically(sentinelPath, {
      channel: safeChannel,
      version: safeVersion,
      previousVersion,
      sha256: verifiedStagedSha,
      artifactBytes: artifactBytes.byteLength,
      artifactOrigin,
      stagedArtifactPath,
      installRoot: installDir,
      installedArtifactPath,
      restartSentinelPath,
      handoffId,
      handoff: handoffDetails,
      appliedAt,
    });

    return {
      ok: true,
      message: `Verified artifact (${verifiedStagedSha.slice(0, 12)}) and installed ${safeVersion} (${safeChannel}) at ${installDir}`,
      installedVersion: safeVersion,
    };
  };

  return {
    canRunUpdate,
    checkLatestRelease,
    executeUpdate,
  };
}
