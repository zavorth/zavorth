import path from "node:path";
import type { ZavorthConfig } from "../../config/types.zavorth.js";
import {
  downloadZavorthHubGitHubSkillArchive,
  downloadZavorthHubSkillArchive,
  downloadZavorthHubSkillArchiveUrl,
  type ZavorthHubDownloadResult,
} from "../../infra/zavorthhub-artifacts.js";
import { isDefaultZavorthHubBaseUrl, resolveZavorthHubBaseUrl } from "../../infra/zavorthhub-client.js";
import {
  checkZavorthHubPackageTrust,
  type ZavorthHubTrustErrorCode,
} from "../../infra/zavorthhub-install-trust.js";
import { normalizeZavorthHubSha256Integrity } from "../../infra/zavorthhub-integrity.js";
import {
  ZAVORTHHUB_SKILLS_SH_TRUST_LABEL,
  ZAVORTHHUB_SKILLS_SH_TRUST_STATE,
  fetchZavorthHubSkillDetail,
  fetchZavorthHubSkillInstallResolution,
  fetchZavorthHubSkillVerification,
  reportZavorthHubSkillInstallTelemetry,
  type ZavorthHubSkillDetail,
  type ZavorthHubSkillInstallResolutionResponse,
} from "../../infra/zavorthhub-skills.js";
import { formatErrorMessage } from "../../infra/errors.js";
import { withExtractedArchiveRoot } from "../../infra/install-flow.js";
import type { PackageDirInstallTransaction } from "../../infra/install-package-dir.js";
import { createSubsystemLogger } from "../../logging/subsystem.js";
import type { InstallSafetyOverrides } from "../../plugins/install-security-scan.types.js";
import {
  ZAVORTHHUB_SKILL_ARCHIVE_ROOT_MARKERS,
  installExtractedSkillRoot,
} from "./archive-install.js";
import { rollbackDeferredSkillInstall } from "./zavorthhub-install-rollback.js";
import { formatZavorthHubSkillRequestError } from "./zavorthhub-request-error.js";
import {
  zavorthHubSkillLockEntry,
  formatZavorthHubSkillRef,
  normalizeGitHubCommitSegment,
  normalizeOptionalStringValue,
  assertZavorthHubSkillInstallState,
  readInstalledZavorthHubSkillFiles,
  recordZavorthHubSkillInstall,
  readZavorthHubSkillsLockfile,
  type ZavorthHubSkillVerificationLock,
  resolveWorkspaceZavorthHubSkills,
} from "./zavorthhub-store.js";
import type { ZavorthHubSkillFileState } from "./skill-tree-digest.js";
import type { ZavorthHubSkillLockEntry, ZavorthHubSkillRef } from "./workspace-types.js";

const log = createSubsystemLogger("skills");

export type Logger = {
  info?: (message: string) => void;
  warn?: (message: string) => void;
  terminalLinks?: boolean;
};

export type ZavorthHubInstallParams = ZavorthHubSkillRef & {
  workspaceDir: string;
  version?: string;
  expectedIntegrity?: string;
  baseUrl?: string;
  force?: boolean;
  forceInstall?: boolean;
  confirmInstall?: (warning?: string) => boolean | Promise<boolean>;
  logger?: Logger;
  config?: ZavorthConfig;
  onInstallPolicyWarning?: InstallSafetyOverrides["onInstallPolicyWarning"];
  /** True when a Template lifecycle caller already owns package coordination. */
  templateManaged?: boolean;
  beforePersistentApply?: () => void;
  beforePersistentEffect?: () => void | Promise<void>;
  assertOwned?: () => void;
  expectedZavorthHubState?: ZavorthHubSkillFileState | null;
  deferCommit?: boolean;
};

export type InstallZavorthHubSkillResult =
  | {
      ok: true;
      slug: string;
      version: string;
      targetDir: string;
      detail?: ZavorthHubSkillDetail;
      warning?: string;
      transaction?: PackageDirInstallTransaction;
    }
  | {
      ok: false;
      error: string;
      code?: ZavorthHubTrustErrorCode;
      version?: string;
      warning?: string;
      replacementBlocked?: string;
      recoveryIncomplete?: boolean;
    };

export function normalizeExpectedArtifactIntegrity(expectedIntegrity: string): string {
  const normalized = normalizeZavorthHubSha256Integrity(expectedIntegrity);
  if (!normalized) {
    throw new Error(`Invalid expected ZavorthHub archive integrity: ${expectedIntegrity}`);
  }
  return normalized;
}

type ZavorthHubOfficialFlagContainer = {
  channel?: unknown;
  official?: unknown;
  isOfficial?: unknown;
};

function hasOfficialZavorthHubFlag(value: ZavorthHubOfficialFlagContainer | null | undefined): boolean {
  return value?.channel === "official" || value?.official === true || value?.isOfficial === true;
}

export function isDefaultOfficialZavorthHubSkillSource(params: {
  baseUrl?: string;
  detail?: ZavorthHubSkillDetail;
  resolution?: Extract<ZavorthHubSkillInstallResolutionResponse, { ok: true }>;
}): boolean {
  if (!isDefaultZavorthHubBaseUrl(params.baseUrl)) {
    return false;
  }
  return (
    hasOfficialZavorthHubFlag(params.detail?.skill) ||
    hasOfficialZavorthHubFlag(params.detail?.owner) ||
    hasOfficialZavorthHubFlag(params.resolution) ||
    (params.resolution?.installKind === "archive" &&
      hasOfficialZavorthHubFlag(params.resolution.archive))
  );
}

export async function resolveInstallVersion(params: {
  slug: string;
  ownerHandle?: string;
  version?: string;
  baseUrl?: string;
}): Promise<{ detail: ZavorthHubSkillDetail; version: string }> {
  const detail = await fetchZavorthHubSkillDetail({
    slug: params.slug,
    ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
    baseUrl: params.baseUrl,
  });
  if (!detail.skill) {
    throw new Error(`Skill "${params.slug}" not found on ZavorthHub.`);
  }
  const version = params.version ?? detail.latestVersion?.version;
  if (!version) {
    throw new Error(`Skill "${params.slug}" has no installable version.`);
  }
  return { detail, version };
}

function normalizeGitHubSourcePath(raw: string): string {
  const parts = raw.replaceAll("\\", "/").split("/").filter(Boolean);
  if (parts.length === 0 || parts.some((part) => part === "." || part === "..")) {
    throw new Error(`Invalid GitHub skill source path: ${raw}`);
  }
  return parts.join("/");
}

export function readVerifiedZavorthHubSkillSourceUrl(raw: unknown): string | undefined {
  const provenance =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : undefined;
  // Only this ZavorthHub variant is server-resolved; other provenance metadata
  // must not become a trusted source link.
  if (provenance?.source !== "server-resolved-github-import") {
    return undefined;
  }
  const repo = normalizeOptionalStringValue(provenance.repo);
  const repoParts = repo?.split("/");
  const commit = normalizeGitHubCommitSegment(provenance.commit);
  if (
    !repo ||
    repoParts?.length !== 2 ||
    repoParts.some((part) => !/^[A-Za-z0-9._-]+$/.test(part)) ||
    !commit
  ) {
    return undefined;
  }
  const pathValue = normalizeOptionalStringValue(provenance.path);
  try {
    const sourcePath = pathValue ? normalizeGitHubSourcePath(pathValue) : undefined;
    const segments = [...repoParts, "tree", commit, ...(sourcePath?.split("/") ?? [])];
    return `https://github.com/${segments.map(encodeURIComponent).join("/")}`;
  } catch {
    return undefined;
  }
}

async function fetchInstallVerificationLock(params: {
  slug: string;
  ownerHandle?: string;
  requestedReference?: string;
  version?: string;
  baseUrl?: string;
  logger?: Logger;
}): Promise<ZavorthHubSkillVerificationLock | undefined> {
  try {
    const verification = await fetchZavorthHubSkillVerification({
      slug: params.slug,
      ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
      ...(params.requestedReference ? { requestedReference: params.requestedReference } : {}),
      version: params.version,
      baseUrl: params.baseUrl,
    });
    return {
      schema: verification.schema,
      ok: verification.ok,
      decision: verification.decision,
      reasons: [...verification.reasons],
      ...(verification.card !== undefined ? { card: verification.card } : {}),
      ...(verification.artifact !== undefined ? { artifact: verification.artifact } : {}),
      ...(verification.provenance !== undefined ? { provenance: verification.provenance } : {}),
      ...(verification.security !== undefined ? { security: verification.security } : {}),
      ...(verification.signature !== undefined ? { signature: verification.signature } : {}),
    };
  } catch (err) {
    params.logger?.warn?.(
      `Skill verification for ${formatZavorthHubSkillRef(params)} failed: ${formatErrorMessage(err)}`,
    );
    return undefined;
  }
}

class ZavorthHubSkillRecoveryError extends Error {}

export async function checkZavorthHubSkillTrust(
  params: ZavorthHubInstallParams & { version: string; skipZavorthHubTrustCheck?: boolean },
): Promise<
  | { ok: true; warning?: string }
  | { ok: false; error: string; code?: ZavorthHubTrustErrorCode; warning?: string }
> {
  if (params.skipZavorthHubTrustCheck) {
    return { ok: true };
  }
  const result = await checkZavorthHubPackageTrust({
    subject: {
      kind: "skill",
      packageName: params.slug,
      workspaceDir: params.workspaceDir,
      ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
    },
    version: params.version,
    baseUrl: params.baseUrl,
    logger: params.logger,
    mode: params.force ? "update" : "install",
    confirmOnUpdate: params.templateManaged === true,
    confirmInstall: params.confirmInstall,
  });
  return result.ok
    ? { ok: true, ...(result.warning ? { warning: result.warning } : {}) }
    : {
        ok: false,
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
        ...(result.warning ? { warning: result.warning } : {}),
      };
}

export async function performZavorthHubSkillInstall(
  params: ZavorthHubInstallParams,
): Promise<InstallZavorthHubSkillResult> {
  try {
    const expectedIntegrity =
      params.expectedIntegrity === undefined
        ? undefined
        : normalizeExpectedArtifactIntegrity(params.expectedIntegrity);
    if (
      params.deferCommit &&
      (!params.templateManaged ||
        !params.force ||
        !params.expectedZavorthHubState ||
        !params.assertOwned)
    ) {
      throw new Error("Deferred skill replacement requires a guarded Template-managed update.");
    }
    const files = resolveWorkspaceZavorthHubSkills(params.workspaceDir);
    const registry = resolveZavorthHubBaseUrl(params.baseUrl);
    await (files?.assertZavorthHubSkillInstallState ?? assertZavorthHubSkillInstallState)({
      workspaceDir: params.workspaceDir,
      slug: params.slug,
      force: params.force,
    });
    const previousLockEntry = params.deferCommit
      ? (await readZavorthHubSkillsLockfile(params.workspaceDir)).skills[params.slug]
      : undefined;
    if (params.deferCommit && !previousLockEntry) {
      throw new Error(`Skill ${JSON.stringify(params.slug)} has no tracked ZavorthHub lock entry.`);
    }

    let version: string;
    let detail: ZavorthHubSkillDetail | undefined;
    let resolution: Extract<ZavorthHubSkillInstallResolutionResponse, { ok: true }> | undefined;
    let trustWarning: string | undefined;
    let official = false;
    let archive: ZavorthHubDownloadResult;
    if (params.version) {
      const resolved = await resolveInstallVersion(params);
      detail = resolved.detail;
      version = resolved.version;
      official = isDefaultOfficialZavorthHubSkillSource({ baseUrl: params.baseUrl, detail });
    } else {
      const resolved = await fetchZavorthHubSkillInstallResolution({
        slug: params.slug,
        ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
        ...(params.requestedReference ? { requestedReference: params.requestedReference } : {}),
        baseUrl: params.baseUrl,
        ...(params.forceInstall ? { forceInstall: true } : {}),
      });
      if (!resolved.ok) {
        if (resolved.reason === "ambiguous_slug") {
          const message = resolved.message ? ` ${resolved.message}` : "";
          throw new Error(
            `Skill "${resolved.slug}" is ambiguous on ZavorthHub. Install an owner-qualified skill, for example: zavorth skills install @owner/${resolved.slug}.${message}`,
          );
        }
        throw new Error(resolved.message || `Skill "${resolved.slug}" is not installable.`);
      }
      resolution = resolved;
      if (resolution.installKind === "github") {
        const commit = normalizeGitHubCommitSegment(resolution.github.commit)?.toLowerCase();
        if (!commit) {
          throw new Error(
            `Skill "${resolution.slug}" resolved to a mutable or invalid GitHub source ref; expected a full 40-character commit SHA.`,
          );
        }
        resolution = { ...resolution, github: { ...resolution.github, commit } };
      }
      if (params.requestedReference) {
        if (
          resolution.installKind !== "github" ||
          resolution.trust?.state !== ZAVORTHHUB_SKILLS_SH_TRUST_STATE
        ) {
          throw new Error(
            `Skill "${params.slug}" did not resolve to an unscanned, commit-pinned GitHub source.`,
          );
        }
        trustWarning = ZAVORTHHUB_SKILLS_SH_TRUST_LABEL;
        params.logger?.warn?.(ZAVORTHHUB_SKILLS_SH_TRUST_LABEL);
      }
      const resolutionOfficial = isDefaultOfficialZavorthHubSkillSource({
        baseUrl: params.baseUrl,
        resolution,
      });
      if (!resolutionOfficial && isDefaultZavorthHubBaseUrl(params.baseUrl)) {
        const request = {
          baseUrl: params.baseUrl,
          slug: params.slug,
          ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
        };
        try {
          const candidate = await fetchZavorthHubSkillDetail(request);
          detail = isDefaultOfficialZavorthHubSkillSource({
            baseUrl: request.baseUrl,
            detail: candidate,
          })
            ? candidate
            : undefined;
        } catch {
          detail = undefined;
        }
      }
      official = isDefaultOfficialZavorthHubSkillSource({
        baseUrl: params.baseUrl,
        detail,
        resolution,
      });
      version =
        resolution.installKind === "github" ? resolution.github.commit : resolution.archive.version;
    }

    if (resolution?.installKind === "github") {
      // GitHub-backed skills are commit resolutions; their resolver owns scan/force policy.
      params.logger?.info?.(`Downloading ${params.slug}@${version} from GitHub…`);
      archive = await downloadZavorthHubGitHubSkillArchive({
        repo: resolution.github.repo,
        commit: resolution.github.commit,
      });
    } else {
      const trust = await checkZavorthHubSkillTrust({
        ...params,
        version,
        skipZavorthHubTrustCheck: official,
      });
      if (!trust.ok) {
        return { ...trust, version };
      }
      trustWarning = trust.warning;
      params.logger?.info?.(`Downloading ${params.slug}@${version} from ZavorthHub…`);
      archive = resolution
        ? await downloadZavorthHubSkillArchiveUrl({
            url: resolution.archive.downloadUrl,
            baseUrl: params.baseUrl,
          })
        : await downloadZavorthHubSkillArchive({
            slug: params.slug,
            ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
            version,
            baseUrl: params.baseUrl,
          });
    }

    try {
      if (expectedIntegrity && archive.integrity !== expectedIntegrity) {
        throw new Error(
          `ZavorthHub archive integrity mismatch: expected ${expectedIntegrity}, got ${archive.integrity}.`,
        );
      }
      const github = resolution?.installKind === "github" ? resolution.github : undefined;
      const authority = official
        ? "official"
        : !github && isDefaultZavorthHubBaseUrl(params.baseUrl)
          ? "zavorth"
          : "third-party";
      const installParams = { ...params };
      const install = await withExtractedArchiveRoot({
        archivePath: archive.archivePath,
        tempDirPrefix: github ? "zavorth-skill-zavorthhub-github-" : "zavorth-skill-zavorthhub-",
        timeoutMs: 120_000,
        // GitHub paths are relative to the repository root; select before checking skill markers.
        ...(github ? {} : { rootMarkers: ZAVORTHHUB_SKILL_ARCHIVE_ROOT_MARKERS }),
        onExtracted: async (rootDir) => {
          const result = await installExtractedSkillRoot({
            workspaceDir: installParams.workspaceDir,
            slug: installParams.slug,
            extractedRoot: github
              ? path.join(rootDir, ...normalizeGitHubSourcePath(github.path).split("/"))
              : rootDir,
            mode: installParams.force ? "update" : "install",
            beforePersistentApply: installParams.beforePersistentApply,
            beforePersistentEffect: installParams.beforePersistentEffect,
            assertOwned: installParams.assertOwned,
            deferCommit: installParams.deferCommit,
            logger: installParams.logger,
            expectedZavorthHubState: installParams.expectedZavorthHubState,
            policy: {
              config: installParams.config,
              onInstallPolicyWarning: installParams.onInstallPolicyWarning,
              installId: "zavorthhub",
              origin: {
                type: "zavorthhub",
                registry,
                slug: installParams.slug,
                ...(installParams.ownerHandle ? { ownerHandle: installParams.ownerHandle } : {}),
                version,
                ...(github
                  ? {
                      repo: github.repo,
                      path: github.path,
                      commit: github.commit,
                      ...(installParams.requestedReference
                        ? { reference: installParams.requestedReference }
                        : {}),
                      ...(installParams.trustState ? { trustState: installParams.trustState } : {}),
                    }
                  : {}),
              },
              source: {
                kind: github ? "git" : "zavorthhub",
                authority,
                mutable: false,
                network: true,
              },
              requestedSpecifier:
                (github ? installParams.requestedReference : undefined) ??
                `zavorthhub:${formatZavorthHubSkillRef(installParams)}@${version}`,
            },
            rootMarkers: ZAVORTHHUB_SKILL_ARCHIVE_ROOT_MARKERS,
          });
          return result.ok
            ? result
            : ({
                ok: false,
                error: result.error,
                ...(result.replacementBlocked !== undefined
                  ? { replacementBlocked: result.replacementBlocked }
                  : {}),
                ...(result.recoveryIncomplete ? { recoveryIncomplete: true } : {}),
              } satisfies InstallZavorthHubSkillResult);
        },
      });
      if (!install.ok) {
        return {
          ok: false,
          error: install.error,
          ...("replacementBlocked" in install && typeof install.replacementBlocked === "string"
            ? { replacementBlocked: install.replacementBlocked }
            : {}),
          ...("recoveryIncomplete" in install && install.recoveryIncomplete
            ? { recoveryIncomplete: true }
            : {}),
        };
      }
      const directoryTransaction = install.transaction;
      if (params.deferCommit && !directoryTransaction) {
        return {
          ok: false,
          error: "Transactional skill replacement did not return a receipt.",
          recoveryIncomplete: true,
        };
      }

      let installedLockEntry: ZavorthHubSkillLockEntry | undefined;
      try {
        const installedAt = Date.now();
        const artifact = {
          kind: archive.artifact,
          sha256: archive.sha256Hex,
          integrity: archive.integrity,
        };
        const verificationVersion = github ? undefined : version;
        const [{ skillFile, fileTreeSha256 }, verification] = await Promise.all([
          (files?.readInstalledZavorthHubSkillFiles ?? readInstalledZavorthHubSkillFiles)({
            skillDir: install.targetDir,
          }),
          fetchInstallVerificationLock({
            slug: params.slug,
            ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
            ...(params.requestedReference ? { requestedReference: params.requestedReference } : {}),
            version: verificationVersion,
            baseUrl: params.baseUrl,
            logger: params.logger,
          }),
        ]);
        const sourceUrl =
          (resolution?.installKind === "github"
            ? normalizeOptionalStringValue(resolution.github.sourceUrl)
            : undefined) ?? readVerifiedZavorthHubSkillSourceUrl(verification?.provenance);
        const trackedMetadata = {
          ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
          ...(params.requestedReference ? { requestedReference: params.requestedReference } : {}),
          ...(params.trustState ? { trustState: params.trustState } : {}),
          installedAt,
          ...(sourceUrl ? { sourceUrl } : {}),
          artifact,
          ...(skillFile ? { skillFile } : {}),
          fileTreeSha256,
        };
        const origin = {
          version: 1 as const,
          registry,
          slug: params.slug,
          ...trackedMetadata,
          installedVersion: version,
        };
        installedLockEntry = zavorthHubSkillLockEntry(origin, verification);
        await params.beforePersistentEffect?.();
        await (files?.recordZavorthHubSkillInstall ?? recordZavorthHubSkillInstall)({
          workspaceDir: params.workspaceDir,
          skillDir: install.targetDir,
          origin,
          verification,
          beforePersistentApply: params.beforePersistentApply,
        });
        const refreshDiscovery = async () => {
          try {
            const { refreshSkillsDiscovery } = await import("../runtime/refresh.js");
            await refreshSkillsDiscovery({
              workspaceDir: params.workspaceDir,
              config: params.config,
            });
          } catch (error) {
            log.warn(
              `Skill metadata saved, but discovery refresh failed: ${formatErrorMessage(error)}`,
            );
          }
        };
        if (!directoryTransaction) {
          await refreshDiscovery();
        }
        await reportZavorthHubSkillInstallTelemetry({
          baseUrl: params.baseUrl,
          slug: params.slug,
          ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
          version,
          ...(params.requestedReference ? { requestedReference: params.requestedReference } : {}),
          ...(params.trustState ? { trustState: params.trustState } : {}),
        }).catch(() => undefined);
        return {
          ok: true,
          slug: params.slug,
          version,
          targetDir: install.targetDir,
          ...(detail ? { detail } : {}),
          ...(trustWarning ? { warning: trustWarning } : {}),
          ...(directoryTransaction && previousLockEntry && installedLockEntry
            ? {
                transaction: {
                  commit: async (assertCurrent) => {
                    await directoryTransaction.commit(assertCurrent);
                    await refreshDiscovery();
                  },
                  rollback: (assertCurrent) =>
                    rollbackDeferredSkillInstall({
                      workspaceDir: params.workspaceDir,
                      slug: params.slug,
                      version,
                      integrity: archive.integrity,
                      previous: previousLockEntry,
                      installed: installedLockEntry,
                      transaction: directoryTransaction,
                      verifyInstalled: true,
                      assertCurrent: assertCurrent ?? params.assertOwned,
                    }),
                } satisfies PackageDirInstallTransaction,
              }
            : {}),
        };
      } catch (error) {
        if (directoryTransaction && previousLockEntry) {
          try {
            await rollbackDeferredSkillInstall({
              workspaceDir: params.workspaceDir,
              slug: params.slug,
              version,
              integrity: archive.integrity,
              previous: previousLockEntry,
              installed: installedLockEntry,
              transaction: directoryTransaction,
              verifyInstalled: false,
              assertCurrent: params.assertOwned,
            });
          } catch (recoveryError) {
            throw new ZavorthHubSkillRecoveryError(
              `${formatErrorMessage(error)}; rollback incomplete: ${formatErrorMessage(recoveryError)}`,
              { cause: new AggregateError([error, recoveryError]) },
            );
          }
        }
        throw error;
      }
    } finally {
      await archive.cleanup().catch(() => undefined);
    }
  } catch (err) {
    return {
      ok: false,
      error: formatZavorthHubSkillRequestError(err, { slug: params.slug, operation: "install" }),
      ...(err instanceof ZavorthHubSkillRecoveryError ? { recoveryIncomplete: true } : {}),
    };
  }
}
