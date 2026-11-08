import { err as resultError, ok, type Result } from "@zavorth/normalization-core/result";
import type { ZavorthConfig } from "../../config/types.zavorth.js";
import { downloadZavorthHubSkillArchive } from "../../infra/zavorthhub-artifacts.js";
import type { ZavorthHubTrustErrorCode } from "../../infra/zavorthhub-install-trust.js";
import { normalizeZavorthHubSha256Integrity } from "../../infra/zavorthhub-integrity.js";
import {
  fetchZavorthHubSkillVerification,
  type ZavorthHubSkillVerificationResponse,
} from "../../infra/zavorthhub-skills.js";
import { formatErrorMessage } from "../../infra/errors.js";
import type { InstallSafetyOverrides } from "../../plugins/install-security-scan.types.js";
import { withZavorthPackageLifecycleLease } from "../../state/zavorth-package-lifecycle-lease.js";
import {
  checkZavorthHubSkillTrust,
  isDefaultOfficialZavorthHubSkillSource,
  normalizeExpectedArtifactIntegrity,
  performZavorthHubSkillInstall,
  resolveInstallVersion,
  type ZavorthHubInstallParams,
  type InstallZavorthHubSkillResult,
  type Logger,
} from "./zavorthhub-install-core.js";
import { formatZavorthHubSkillRequestError } from "./zavorthhub-request-error.js";
import {
  preflightSkillOwnerState,
  resolveRequestedUpdateSlug,
  resolveTrackedUpdateTarget,
  type ZavorthHubSkillInstallPreflightResult,
} from "./zavorthhub-status.js";
import {
  parseRequestedZavorthHubSkillRef,
  readZavorthHubSkillsLockfile,
  resolveWorkspaceZavorthHubSkills,
} from "./zavorthhub-store.js";
import {
  guardTrackedSkillLocalState,
  type ZavorthHubSkillUninstallPlan,
} from "./zavorthhub-uninstall.js";
import { normalizeTrackedSkillSlug } from "./install-paths.js";

export { readVerifiedZavorthHubSkillSourceUrl } from "./zavorthhub-install-core.js";
export {
  resolveZavorthHubSkillVerificationTarget,
  searchSkillsFromZavorthHub,
} from "./zavorthhub-status.js";
export { readTrackedZavorthHubSkillSlugs } from "./zavorthhub-store.js";

export async function verifySkillWithZavorthHub(
  params: Parameters<typeof fetchZavorthHubSkillVerification>[0],
): Promise<Result<ZavorthHubSkillVerificationResponse, string>> {
  try {
    return ok(await fetchZavorthHubSkillVerification(params));
  } catch (error) {
    return resultError(
      formatZavorthHubSkillRequestError(error, { slug: params.slug, operation: "verify" }),
    );
  }
}

type UpdateZavorthHubSkillResult =
  | {
      ok: true;
      slug: string;
      previousVersion: string | null;
      version: string;
      changed: boolean;
      targetDir: string;
      warning?: string;
    }
  | {
      ok: false;
      error: string;
      code?: ZavorthHubTrustErrorCode | "force_required";
      version?: string;
      warning?: string;
    };

async function installZavorthHubSkillReference(
  params: ZavorthHubInstallParams,
  referenceKind: "requested" | "tracked",
): Promise<InstallZavorthHubSkillResult> {
  try {
    const ref: ReturnType<typeof parseRequestedZavorthHubSkillRef> =
      referenceKind === "tracked"
        ? { slug: normalizeTrackedSkillSlug(params.slug) }
        : parseRequestedZavorthHubSkillRef(params.slug);
    if (ref.requestedReference && params.version) {
      throw new Error("--version is not supported for skills-sh references.");
    }
    return await performZavorthHubSkillInstall({
      ...params,
      ...ref,
    });
  } catch (err) {
    return { ok: false, error: formatErrorMessage(err) };
  }
}

export async function preflightSkillFromZavorthHub(params: {
  workspaceDir: string;
  slug: string;
  version: string;
  expectedIntegrity?: string;
  baseUrl?: string;
  logger?: Logger;
}): Promise<ZavorthHubSkillInstallPreflightResult> {
  try {
    const tracking = resolveWorkspaceZavorthHubSkills(params.workspaceDir);
    const preflightOwnerState = tracking?.preflightSkillOwnerState ?? preflightSkillOwnerState;
    const requested = parseRequestedZavorthHubSkillRef(params.slug);
    const resolved = await resolveInstallVersion({
      slug: requested.slug,
      ...(requested.ownerHandle ? { ownerHandle: requested.ownerHandle } : {}),
      version: params.version,
      baseUrl: params.baseUrl,
    });
    if (resolved.version !== params.version) {
      return {
        ok: false,
        code: "skill_version_resolution_mismatch",
        error: `Skill ${params.slug}@${params.version} resolved to ${resolved.version}.`,
      };
    }
    const trust = await checkZavorthHubSkillTrust({
      workspaceDir: params.workspaceDir,
      slug: requested.slug,
      ...(requested.ownerHandle ? { ownerHandle: requested.ownerHandle } : {}),
      version: resolved.version,
      baseUrl: params.baseUrl,
      logger: params.logger,
      skipZavorthHubTrustCheck: isDefaultOfficialZavorthHubSkillSource({
        baseUrl: params.baseUrl,
        detail: resolved.detail,
      }),
    });
    if (!trust.ok) {
      return {
        ok: false,
        code: trust.code ?? "skill_trust_required",
        error: trust.error,
      };
    }

    const preflightOwner = async (integrity: string) => {
      const owner = await preflightOwnerState({
        workspaceDir: params.workspaceDir,
        requested,
        requestedLabel: params.slug,
        version: resolved.version,
        integrity,
      });
      return {
        ...owner,
        integrity,
        ...(trust.warning ? { warning: trust.warning } : {}),
      };
    };
    if (params.expectedIntegrity) {
      return await preflightOwner(normalizeExpectedArtifactIntegrity(params.expectedIntegrity));
    }

    const archive = await downloadZavorthHubSkillArchive({
      slug: requested.slug,
      ...(requested.ownerHandle ? { ownerHandle: requested.ownerHandle } : {}),
      version: resolved.version,
      baseUrl: params.baseUrl,
    });
    try {
      const integrity = normalizeZavorthHubSha256Integrity(archive.integrity);
      if (!integrity) {
        return {
          ok: false,
          code: "skill_integrity_unavailable",
          error: `Skill ${params.slug}@${params.version} did not resolve a valid artifact integrity.`,
        };
      }
      return await preflightOwner(integrity);
    } finally {
      await archive.cleanup().catch(() => undefined);
    }
  } catch (err) {
    return { ok: false, code: "skill_preflight_failed", error: formatErrorMessage(err) };
  }
}

export async function installSkillFromZavorthHub(
  params: Omit<ZavorthHubInstallParams, "ownerHandle" | "requestedReference" | "trustState">,
): Promise<InstallZavorthHubSkillResult> {
  if (params.templateManaged) {
    return await installZavorthHubSkillReference(params, "requested");
  }
  return await withZavorthPackageLifecycleLease(
    { kind: "skill", source: "zavorthhub", ref: params.slug, workspace: params.workspaceDir },
    () => installZavorthHubSkillReference(params, "requested"),
  );
}

export async function updateSkillsFromZavorthHub(params: {
  workspaceDir: string;
  slug?: string;
  baseUrl?: string;
  force?: boolean;
  forceInstall?: boolean;
  logger?: Logger;
  config?: ZavorthConfig;
  onInstallPolicyWarning?: InstallSafetyOverrides["onInstallPolicyWarning"];
}): Promise<UpdateZavorthHubSkillResult[]> {
  const tracking = resolveWorkspaceZavorthHubSkills(params.workspaceDir);
  const lock = await (tracking?.readZavorthHubSkillsLockfile ?? readZavorthHubSkillsLockfile)(
    params.workspaceDir,
  );
  const slugs = params.slug
    ? [
        await (tracking?.resolveRequestedUpdateSlug ?? resolveRequestedUpdateSlug)({
          workspaceDir: params.workspaceDir,
          requestedSlug: params.slug,
          lock,
        }),
      ]
    : Object.keys(lock.skills).map((slug) => normalizeTrackedSkillSlug(slug));
  const results: UpdateZavorthHubSkillResult[] = [];
  for (const slug of slugs) {
    const tracked = await (tracking?.resolveTrackedUpdateTarget ?? resolveTrackedUpdateTarget)({
      workspaceDir: params.workspaceDir,
      slug,
      lock,
      baseUrl: params.baseUrl,
    });
    if (!tracked.ok) {
      results.push({ ok: false, error: tracked.error });
      continue;
    }
    const install = await withZavorthPackageLifecycleLease(
      { kind: "skill", source: "zavorthhub", ref: tracked.slug, workspace: params.workspaceDir },
      async () => {
        let localPlan: ZavorthHubSkillUninstallPlan | undefined;
        if (!params.force) {
          // Carry the verified digests into the install transaction. Re-resolving the
          // live path after download would leave another check-to-backup race.
          const local = await (
            tracking?.guardTrackedSkillLocalState ?? guardTrackedSkillLocalState
          )({
            workspaceDir: params.workspaceDir,
            slug: tracked.slug,
            previousVersion: tracked.previousVersion,
          });
          if (!local.ok) {
            return {
              ok: false as const,
              code: "force_required" as const,
              error: `${local.error} Updating replaces the installed skill directory.`,
            };
          }
          localPlan = local.plan;
        }
        const installed = await installZavorthHubSkillReference(
          {
            workspaceDir: params.workspaceDir,
            slug: tracked.slug,
            ...(tracked.ownerHandle ? { ownerHandle: tracked.ownerHandle } : {}),
            ...(tracked.requestedReference
              ? { requestedReference: tracked.requestedReference }
              : {}),
            ...(tracked.trustState ? { trustState: tracked.trustState } : {}),
            baseUrl: tracked.baseUrl,
            force: true,
            forceInstall: params.forceInstall,
            logger: params.logger,
            config: params.config,
            onInstallPolicyWarning: params.onInstallPolicyWarning,
            ...(params.force ? {} : { expectedZavorthHubState: localPlan ?? null }),
          },
          "tracked",
        );
        if (!installed.ok && installed.replacementBlocked) {
          return {
            ok: false as const,
            code: "force_required" as const,
            error: installed.replacementBlocked,
          };
        }
        return installed;
      },
    );
    results.push(
      install.ok
        ? {
            ok: true,
            slug: tracked.slug,
            previousVersion: tracked.previousVersion,
            version: install.version,
            changed: tracked.previousVersion !== install.version,
            targetDir: install.targetDir,
            ...(install.warning ? { warning: install.warning } : {}),
          }
        : install,
    );
  }
  return results;
}
