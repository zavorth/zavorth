import {
  normalizeLowercaseStringOrEmpty,
  normalizeOptionalString,
} from "@zavorth/normalization-core/string-coerce";
import { sanitizeTerminalText } from "../../packages/terminal-core/src/safe-text.js";
import {
  DEFAULT_MAX_ARCHIVE_BYTES_ZIP,
  DEFAULT_MAX_ENTRIES,
  DEFAULT_MAX_EXTRACTED_BYTES,
  DEFAULT_MAX_ENTRY_BYTES,
  type ArchiveEntryKind,
} from "../infra/archive.js";
import { downloadZavorthHubPackageArchive } from "../infra/zavorthhub-artifacts.js";
import {
  ZavorthHubRequestError,
  isDefaultZavorthHubBaseUrl,
  resolveZavorthHubBaseUrl,
} from "../infra/zavorthhub-client.js";
import { checkZavorthHubPackageTrust } from "../infra/zavorthhub-install-trust.js";
import {
  normalizeZavorthHubSha256Integrity,
  normalizeZavorthHubSha256Hex,
} from "../infra/zavorthhub-integrity.js";
import {
  fetchZavorthHubPackageArtifact,
  fetchZavorthHubPackageDetail,
  fetchZavorthHubPackageVersion,
  resolveLatestVersionFromPackage,
  type ZavorthHubPackageArtifactSummary,
  type ZavorthHubPackageArtifactResolverResponse,
  type ZavorthHubPackageCompatibility,
  type ZavorthHubPackageDetail,
  type ZavorthHubPackageZavorthPackSummary,
  type ZavorthHubResolvedArtifact,
} from "../infra/zavorthhub-packages.js";
import { parseZavorthHubPluginSpec } from "../infra/zavorthhub-spec.js";
import { formatErrorMessage } from "../infra/errors.js";
import type { ExtractedArchiveVerification } from "../infra/install-flow.js";
import type { TimedInstallModeOptions } from "../infra/install-mode-options.js";
import { withInstallActivity } from "../infra/install-progress.js";
import { resolveCompatibilityHostVersion } from "../version.js";
import type { RuntimeVersionEnv } from "../version.js";
import {
  ZAVORTHHUB_GENERATED_ARCHIVE_METADATA_FILE,
  mapZavorthHubArchiveReadFailure,
  verifyZavorthHubExtractedFiles,
  type ZavorthHubFileVerificationEntry,
} from "./zavorthhub-archive-verification.js";
import {
  buildZavorthHubInstallFailure,
  ZAVORTHHUB_INSTALL_ERROR_CODE,
  type ZavorthHubInstallFailure,
} from "./zavorthhub-error-codes.js";
import {
  normalizeZavorthHubZavorthPackInstallFields,
  type ZavorthHubPluginInstallRecordFields,
} from "./zavorthhub-install-records.js";
import { isDefaultOfficialZavorthHubPackage } from "./zavorthhub-official-source.js";
import {
  formatZavorthHubReleaseLabel,
  formatZavorthHubSpecifier,
  logZavorthHubPackageSummary,
  type PluginInstallLogger,
} from "./zavorthhub-presentation.js";
import type { InstallSafetyOverrides } from "./install-security-scan.js";
import { copyPluginInstallTransactionRequest } from "./install-transaction.js";
import type { PluginInstallArtifactCallbacks } from "./install-types.js";
import {
  installPluginFromArchive,
  PLUGIN_INSTALL_ERROR_CODE,
  type InstallPluginResult,
} from "./install.js";
import { checkMinHostVersion } from "./min-host-version.js";
import { satisfiesPluginApiRange } from "./package-compat.js";

export { ZAVORTHHUB_INSTALL_ERROR_CODE };

type ZavorthHubFileEntryLike = {
  path?: unknown;
  sha256?: unknown;
};

type ZavorthHubArchiveVerification =
  | {
      kind: "archive-integrity";
      integrity: string;
    }
  | {
      kind: "file-list";
      files: ZavorthHubFileVerificationEntry[];
    };

type ZavorthHubArchiveVerificationResolution =
  | {
      ok: true;
      verification: ZavorthHubArchiveVerification | null;
    }
  | ZavorthHubInstallFailure;

type ZavorthHubArtifactResolverVersion = NonNullable<
  Exclude<ZavorthHubPackageArtifactResolverResponse["version"], string | null | undefined>
>;

type ZavorthHubInstallArtifactDecision = {
  version: string;
  compatibility?: ZavorthHubPackageCompatibility | null;
  verification: ZavorthHubArchiveVerification | null;
  zavorthpack?: ZavorthHubPackageArtifactSummary | ZavorthHubPackageZavorthPackSummary | null;
};

const ZAVORTHHUB_ARCHIVE_LIMITS = {
  maxArchiveBytes: DEFAULT_MAX_ARCHIVE_BYTES_ZIP,
  maxEntries: DEFAULT_MAX_ENTRIES,
  maxExtractedBytes: DEFAULT_MAX_EXTRACTED_BYTES,
  maxEntryBytes: DEFAULT_MAX_ENTRY_BYTES,
};

function resolveZavorthHubZavorthPackArtifactSha256(
  zavorthpack: ZavorthHubPackageArtifactSummary | ZavorthHubPackageZavorthPackSummary | null | undefined,
): string | null {
  const isNpmPackArtifact =
    zavorthpack && "kind" in zavorthpack && normalizeOptionalString(zavorthpack.kind) === "npm-pack";
  const isLegacyZavorthPack = zavorthpack && "available" in zavorthpack && zavorthpack.available;
  if ((!isNpmPackArtifact && !isLegacyZavorthPack) || typeof zavorthpack.sha256 !== "string") {
    return null;
  }
  return normalizeZavorthHubSha256Hex(zavorthpack.sha256);
}

function resolveZavorthHubNpmPackArtifact(
  version: Pick<ZavorthHubArtifactResolverVersion, "artifact" | "zavorthpack">,
): ZavorthHubPackageArtifactSummary | ZavorthHubPackageZavorthPackSummary | null {
  if (version.artifact?.kind === "npm-pack") {
    return version.artifact;
  }
  if (version.zavorthpack?.available === true) {
    return version.zavorthpack;
  }
  return null;
}

type ZavorthHubResolvedArtifactWire = {
  artifactKind?: string | null;
  kind?: string | null;
  artifactSha256?: string | null;
  sha256?: string | null;
  npmIntegrity?: string | null;
  npmShasum?: string | null;
  size?: number | null;
  downloadUrl?: string | null;
};

function resolveTopLevelNpmPackArtifact(
  artifact: ZavorthHubResolvedArtifact | null | undefined,
): ZavorthHubPackageArtifactSummary | null {
  const wire = artifact as ZavorthHubResolvedArtifactWire | null | undefined;
  const artifactKind = wire?.artifactKind ?? wire?.kind;
  if (artifactKind !== "npm-pack") {
    return null;
  }
  if (typeof wire?.npmIntegrity !== "string") {
    return null;
  }
  return {
    kind: "npm-pack",
    format: "tgz",
    sha256: wire.artifactSha256 ?? wire.sha256 ?? null,
    npmIntegrity: wire.npmIntegrity,
    npmShasum: wire.npmShasum ?? null,
    size: wire.size ?? null,
    downloadUrl: wire.downloadUrl ?? null,
  };
}

function resolveTopLevelLegacyArchiveVerification(
  artifact: ZavorthHubResolvedArtifact | null | undefined,
): ZavorthHubArchiveVerification | null {
  const wire = artifact as ZavorthHubResolvedArtifactWire | null | undefined;
  const artifactKind = wire?.artifactKind ?? wire?.kind;
  const artifactSha256 = wire?.artifactSha256 ?? wire?.sha256;
  if (artifactKind !== "legacy-zip" || typeof artifactSha256 !== "string") {
    return null;
  }
  const integrity = normalizeZavorthHubSha256Integrity(artifactSha256);
  return integrity ? { kind: "archive-integrity", integrity } : null;
}

function mapZavorthHubRequestError(
  error: unknown,
  context: { stage: "package" | "version"; name: string; version?: string },
): ZavorthHubInstallFailure {
  if (error instanceof ZavorthHubRequestError && error.status === 404) {
    if (context.stage === "package") {
      return buildZavorthHubInstallFailure(
        "Package not found on ZavorthHub.",
        ZAVORTHHUB_INSTALL_ERROR_CODE.PACKAGE_NOT_FOUND,
      );
    }
    return buildZavorthHubInstallFailure(
      `Version not found on ZavorthHub: ${context.name}@${context.version ?? "unknown"}.`,
      ZAVORTHHUB_INSTALL_ERROR_CODE.VERSION_NOT_FOUND,
    );
  }
  return buildZavorthHubInstallFailure(formatErrorMessage(error));
}

function isZavorthHubArtifactDownloadPolicyBlock(error: unknown): boolean {
  if (!(error instanceof ZavorthHubRequestError)) {
    return false;
  }
  const body = normalizeLowercaseStringOrEmpty(error.responseBody);
  return (
    body.includes("blocked from download") ||
    body.includes("download disabled") ||
    body.includes("disabled download") ||
    body.includes("cannot be downloaded") ||
    body.includes("malicious") ||
    body.includes("quarantine") ||
    body.includes("revoked")
  );
}

function validateZavorthHubRelativePath(value: unknown): { path: string } | { error: string } {
  if (typeof value !== "string") {
    return { error: `non-string value of type ${typeof value}` };
  }
  if (value.length === 0) {
    return { error: "empty string" };
  }
  if (value.trim() !== value) {
    return { error: `path "${value}" has leading or trailing whitespace` };
  }
  if (value.includes("\\")) {
    return { error: `path "${value}" contains backslashes` };
  }
  if (value.startsWith("/")) {
    return { error: `path "${value}" is absolute` };
  }
  const segments = value.split("/");
  if (segments.some((segment) => segment.length === 0)) {
    return { error: `path "${value}" contains an empty segment` };
  }
  if (segments.some((segment) => segment === "." || segment === "..")) {
    return { error: `path "${value}" contains dot segments` };
  }
  return { path: value };
}

function describeInvalidZavorthHubSha256(value: unknown): string {
  if (typeof value !== "string") {
    return `non-string value of type ${typeof value}`;
  }
  if (value.length === 0) {
    return "empty string";
  }
  if (value.trim().length === 0) {
    return "whitespace-only string";
  }
  return `value "${value}" is not a 64-character hexadecimal SHA-256 digest`;
}

function resolveZavorthHubArchiveVerification(
  metadata: Pick<ZavorthHubArtifactResolverVersion, "sha256hash" | "files">,
  packageName: string,
  version: string,
): ZavorthHubArchiveVerificationResolution {
  const sha256hashValue = metadata.sha256hash;
  const sha256hash = normalizeOptionalString(sha256hashValue);
  const integrity = sha256hash ? normalizeZavorthHubSha256Integrity(sha256hash) : null;
  if (integrity) {
    return {
      ok: true,
      verification: {
        kind: "archive-integrity",
        integrity,
      },
    };
  }
  if (sha256hashValue !== undefined && sha256hashValue !== null) {
    const detail =
      typeof sha256hashValue === "string" && sha256hashValue.trim().length === 0
        ? "empty string"
        : typeof sha256hashValue === "string"
          ? `unrecognized value "${sha256hashValue.trim()}"`
          : `non-string value of type ${typeof sha256hashValue}`;
    return buildZavorthHubInstallFailure(
      `ZavorthHub version metadata for "${packageName}@${version}" has an invalid sha256hash (${detail}).`,
      ZAVORTHHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
    );
  }
  const files = metadata.files;
  if (!Array.isArray(files) || files.length === 0) {
    return {
      ok: true,
      verification: null,
    };
  }
  const normalizedFiles: ZavorthHubFileVerificationEntry[] = [];
  const seenPaths = new Set<string>();
  for (const [index, file] of files.entries()) {
    if (!file || typeof file !== "object") {
      return buildZavorthHubInstallFailure(
        `ZavorthHub version metadata for "${packageName}@${version}" has an invalid files[${index}] entry (expected an object, got ${file === null ? "null" : typeof file}).`,
        ZAVORTHHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      );
    }
    const fileRecord = file as ZavorthHubFileEntryLike;
    const validatedPath = validateZavorthHubRelativePath(fileRecord.path);
    const sha256Value = normalizeOptionalString(fileRecord.sha256);
    const sha256 = sha256Value ? normalizeZavorthHubSha256Hex(sha256Value) : null;
    if ("error" in validatedPath) {
      return buildZavorthHubInstallFailure(
        `ZavorthHub version metadata for "${packageName}@${version}" has an invalid files[${index}].path (${validatedPath.error}).`,
        ZAVORTHHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      );
    }
    const filePath = validatedPath.path;
    if (filePath === ZAVORTHHUB_GENERATED_ARCHIVE_METADATA_FILE) {
      return buildZavorthHubInstallFailure(
        `ZavorthHub version metadata for "${packageName}@${version}" must not include generated file "${filePath}" in files[].`,
        ZAVORTHHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      );
    }
    if (!sha256) {
      return buildZavorthHubInstallFailure(
        `ZavorthHub version metadata for "${packageName}@${version}" has an invalid files[${index}].sha256 (${describeInvalidZavorthHubSha256(fileRecord.sha256)}).`,
        ZAVORTHHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      );
    }
    if (seenPaths.has(filePath)) {
      return buildZavorthHubInstallFailure(
        `ZavorthHub version metadata for "${packageName}@${version}" has duplicate files[] path "${filePath}".`,
        ZAVORTHHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
      );
    }
    seenPaths.add(filePath);
    normalizedFiles.push({ path: filePath, sha256 });
  }
  return {
    ok: true,
    verification: {
      kind: "file-list",
      files: normalizedFiles,
    },
  };
}

async function resolveCompatiblePackageVersion(params: {
  detail: ZavorthHubPackageDetail;
  requestedVersion?: string;
  baseUrl?: string;
  token?: string;
  timeoutMs?: number;
}): Promise<({ ok: true } & ZavorthHubInstallArtifactDecision) | ZavorthHubInstallFailure> {
  const requestedVersion = params.requestedVersion
    ? (params.detail.package?.tags?.[params.requestedVersion] ?? params.requestedVersion)
    : resolveLatestVersionFromPackage(params.detail);
  if (!requestedVersion) {
    return buildZavorthHubInstallFailure(
      `ZavorthHub package "${params.detail.package?.name ?? "unknown"}" has no installable version.`,
      ZAVORTHHUB_INSTALL_ERROR_CODE.NO_INSTALLABLE_VERSION,
    );
  }
  let artifactResponse: ZavorthHubPackageArtifactResolverResponse;
  try {
    artifactResponse = await fetchZavorthHubPackageArtifact({
      name: params.detail.package?.name ?? "",
      version: requestedVersion,
      baseUrl: params.baseUrl,
      token: params.token,
      timeoutMs: params.timeoutMs,
    });
  } catch (error) {
    if (
      error instanceof ZavorthHubRequestError &&
      error.status === 404 &&
      error.requestPath.endsWith("/artifact")
    ) {
      try {
        const versionDetail = await fetchZavorthHubPackageVersion({
          name: params.detail.package?.name ?? "",
          version: requestedVersion,
          baseUrl: params.baseUrl,
          token: params.token,
          timeoutMs: params.timeoutMs,
        });
        artifactResponse = { version: versionDetail.version };
      } catch (versionError) {
        return mapZavorthHubRequestError(versionError, {
          stage: "version",
          name: params.detail.package?.name ?? "unknown",
          version: requestedVersion,
        });
      }
    } else {
      return mapZavorthHubRequestError(error, {
        stage: "version",
        name: params.detail.package?.name ?? "unknown",
        version: requestedVersion,
      });
    }
  }
  let artifactVersion: ZavorthHubArtifactResolverVersion;
  if (
    artifactResponse.version &&
    typeof artifactResponse.version === "object" &&
    !Array.isArray(artifactResponse.version)
  ) {
    artifactVersion = artifactResponse.version;
  } else if (
    typeof artifactResponse.version === "string" &&
    artifactResponse.version.trim().length > 0
  ) {
    artifactVersion = { version: artifactResponse.version.trim() };
  } else {
    artifactVersion = { version: requestedVersion };
  }
  const resolvedVersion = normalizeOptionalString(artifactVersion.version) ?? requestedVersion;
  const latestVersion = resolveLatestVersionFromPackage(params.detail);
  // Only fall back to package-level compatibility when the resolved version is the
  // package latest. Older pinned versions should not inherit the latest version's
  // compatibility requirements.
  const packageCompatibilityFallback =
    resolvedVersion === latestVersion ? (params.detail.package?.compatibility ?? null) : null;
  // When the artifact endpoint returns sparse metadata (no compatibility) for a
  // pinned older version, fetch the version endpoint which may have the real
  // version-specific compatibility data.
  let versionEndpointCompatibility: ZavorthHubPackageCompatibility | null = null;
  if (!artifactVersion.compatibility && resolvedVersion !== latestVersion) {
    try {
      const selectedVersion = await fetchZavorthHubPackageVersion({
        name: params.detail.package?.name ?? "",
        version: resolvedVersion,
        baseUrl: params.baseUrl,
        token: params.token,
        timeoutMs: params.timeoutMs,
      });
      versionEndpointCompatibility = selectedVersion.version?.compatibility ?? null;
    } catch (error) {
      return mapZavorthHubRequestError(error, {
        stage: "version",
        name: params.detail.package?.name ?? "unknown",
        version: resolvedVersion,
      });
    }
  }
  const compatibility =
    artifactVersion.compatibility ?? versionEndpointCompatibility ?? packageCompatibilityFallback;
  if (params.detail.package?.family === "skill") {
    return {
      ok: true,
      version: resolvedVersion,
      compatibility,
      verification: null,
      zavorthpack:
        artifactVersion.zavorthpack ?? resolveTopLevelNpmPackArtifact(artifactResponse.artifact),
    };
  }
  const zavorthpack =
    resolveZavorthHubNpmPackArtifact(artifactVersion) ??
    resolveTopLevelNpmPackArtifact(artifactResponse.artifact);
  const verificationState = resolveZavorthHubArchiveVerification(
    artifactVersion,
    params.detail.package?.name ?? "unknown",
    resolvedVersion,
  );
  if (!verificationState.ok && !resolveZavorthHubZavorthPackArtifactSha256(zavorthpack)) {
    return verificationState;
  }
  return {
    ok: true,
    version: resolvedVersion,
    compatibility,
    verification: verificationState.ok
      ? (verificationState.verification ??
        resolveTopLevelLegacyArchiveVerification(artifactResponse.artifact))
      : null,
    zavorthpack,
  };
}

export async function installPluginFromZavorthHub(
  params: InstallSafetyOverrides &
    TimedInstallModeOptions<PluginInstallLogger> &
    PluginInstallArtifactCallbacks & {
      spec: string;
      baseUrl?: string;
      token?: string;
      extensionsDir?: string;
      expectedPluginId?: string;
      expectedIntegrity?: string;
      env?: RuntimeVersionEnv;
      confirmOnUpdate?: boolean;
      confirmInstall?: (warning?: string) => boolean | Promise<boolean>;
      requireZavorthHubTrust?: boolean;
    },
): Promise<
  | ({
      ok: true;
    } & Extract<InstallPluginResult, { ok: true }> & {
        zavorthhub: ZavorthHubPluginInstallRecordFields;
        packageName: string;
        warning?: string;
      })
  | ZavorthHubInstallFailure
  | Extract<InstallPluginResult, { ok: false }>
> {
  const parsed = parseZavorthHubPluginSpec(params.spec);
  if (!parsed?.name) {
    return buildZavorthHubInstallFailure(
      `invalid ZavorthHub plugin spec: ${params.spec}`,
      ZAVORTHHUB_INSTALL_ERROR_CODE.INVALID_SPEC,
    );
  }
  const expectedIntegrity =
    params.expectedIntegrity === undefined
      ? undefined
      : normalizeZavorthHubSha256Integrity(params.expectedIntegrity);
  if (params.expectedIntegrity !== undefined && !expectedIntegrity) {
    return buildZavorthHubInstallFailure(
      `invalid expected ZavorthHub archive integrity: ${sanitizeTerminalText(params.expectedIntegrity)}`,
      ZAVORTHHUB_INSTALL_ERROR_CODE.MISSING_ARCHIVE_INTEGRITY,
    );
  }

  params.logger?.info?.(`Resolving ${formatZavorthHubSpecifier(parsed)}…`);
  const resolved = await withInstallActivity(params.logger, "resolve", async () => {
    let detail: ZavorthHubPackageDetail;
    try {
      detail = await fetchZavorthHubPackageDetail({
        name: parsed.name,
        baseUrl: params.baseUrl,
        token: params.token,
        timeoutMs: params.timeoutMs,
      });
    } catch (error) {
      return mapZavorthHubRequestError(error, {
        stage: "package",
        name: parsed.name,
      });
    }
    const versionState = await resolveCompatiblePackageVersion({
      detail,
      requestedVersion: parsed.version,
      baseUrl: params.baseUrl,
      token: params.token,
      timeoutMs: params.timeoutMs,
    });
    if (!versionState.ok) {
      return versionState;
    }
    const runtimeVersion = resolveCompatibilityHostVersion(params.env);
    const compatibility = versionState.compatibility;
    const pkg = detail.package;
    if (!pkg) {
      return buildZavorthHubInstallFailure(
        "Package not found on ZavorthHub.",
        ZAVORTHHUB_INSTALL_ERROR_CODE.PACKAGE_NOT_FOUND,
      );
    }
    if (pkg.family === "skill") {
      const installRef = pkg.ownerHandle ? `@${pkg.ownerHandle}/${pkg.name}` : pkg.name;
      return buildZavorthHubInstallFailure(
        `"${pkg.name}" is a skill. Use "zavorth skills install ${installRef}" instead.`,
        ZAVORTHHUB_INSTALL_ERROR_CODE.SKILL_PACKAGE,
      );
    }
    if (pkg.family !== "code-plugin" && pkg.family !== "bundle-plugin") {
      return buildZavorthHubInstallFailure(
        `Unsupported ZavorthHub package family: ${pkg.family}`,
        ZAVORTHHUB_INSTALL_ERROR_CODE.UNSUPPORTED_FAMILY,
      );
    }
    if (pkg.channel === "private") {
      return buildZavorthHubInstallFailure(
        `"${pkg.name}" is private on ZavorthHub and cannot be installed anonymously.`,
        ZAVORTHHUB_INSTALL_ERROR_CODE.PRIVATE_PACKAGE,
      );
    }

    if (
      compatibility?.pluginApiRange &&
      !satisfiesPluginApiRange(runtimeVersion, compatibility.pluginApiRange)
    ) {
      return buildZavorthHubInstallFailure(
        `Plugin "${pkg.name}" requires plugin API ${compatibility.pluginApiRange}, but this Zavorth runtime exposes ${runtimeVersion}. Upgrade Zavorth or choose an explicit compatible plugin version.`,
        ZAVORTHHUB_INSTALL_ERROR_CODE.INCOMPATIBLE_PLUGIN_API,
      );
    }

    const minGatewayVersion = compatibility?.minGatewayVersion;
    if (minGatewayVersion) {
      const minGatewayVersionCheck = checkMinHostVersion({
        currentVersion: runtimeVersion,
        minHostVersion: minGatewayVersion,
        allowLegacyBareSemver: true,
      });
      if (!minGatewayVersionCheck.ok) {
        if (minGatewayVersionCheck.kind === "invalid") {
          return buildZavorthHubInstallFailure(
            `ZavorthHub package "${pkg.name}" declares invalid minGatewayVersion metadata "${sanitizeTerminalText(minGatewayVersion)}"; report the package metadata to its publisher.`,
            ZAVORTHHUB_INSTALL_ERROR_CODE.INVALID_GATEWAY_VERSION,
          );
        }
        if (minGatewayVersionCheck.kind === "unknown_host_version") {
          return buildZavorthHubInstallFailure(
            `Plugin "${pkg.name}" requires Zavorth >=${minGatewayVersionCheck.requirement.minimumLabel}, but this host version could not be determined. Re-run from a released build or set ZAVORTH_VERSION and retry.`,
            ZAVORTHHUB_INSTALL_ERROR_CODE.UNKNOWN_GATEWAY_VERSION,
          );
        }
        return buildZavorthHubInstallFailure(
          `Plugin "${pkg.name}" requires Zavorth >=${minGatewayVersionCheck.requirement.minimumLabel}, but this host is ${minGatewayVersionCheck.currentVersion}. Upgrade Zavorth or choose an explicit compatible plugin version.`,
          ZAVORTHHUB_INSTALL_ERROR_CODE.INCOMPATIBLE_GATEWAY,
        );
      }
    }
    const zavorthhubFamily = pkg.family;
    const expectedPluginIdInput = params.expectedPluginId;
    const packageRuntimeId = normalizeOptionalString(detail.package?.runtimeId);
    const capabilitiesRuntimeId = normalizeOptionalString(detail.package?.capabilities?.runtimeId);
    if (packageRuntimeId && capabilitiesRuntimeId && packageRuntimeId !== capabilitiesRuntimeId) {
      const failure: Extract<InstallPluginResult, { ok: false }> = {
        ok: false,
        error: `ZavorthHub package runtime id mismatch: package advertises "${sanitizeTerminalText(packageRuntimeId)}" but capabilities advertise "${sanitizeTerminalText(capabilitiesRuntimeId)}".`,
        code: PLUGIN_INSTALL_ERROR_CODE.PLUGIN_ID_MISMATCH,
      };
      return failure;
    }

    const advertisedRuntimeId = packageRuntimeId ?? capabilitiesRuntimeId;
    const expectedPluginId = normalizeOptionalString(expectedPluginIdInput);
    if (expectedPluginId && advertisedRuntimeId && expectedPluginId !== advertisedRuntimeId) {
      const failure: Extract<InstallPluginResult, { ok: false }> = {
        ok: false,
        error: `ZavorthHub package runtime id mismatch: expected "${sanitizeTerminalText(expectedPluginId)}", got "${sanitizeTerminalText(advertisedRuntimeId)}".`,
        code: PLUGIN_INSTALL_ERROR_CODE.PLUGIN_ID_MISMATCH,
      };
      return failure;
    }
    const resolvedExpectedPluginId = expectedPluginId ?? advertisedRuntimeId;
    return {
      ok: true as const,
      detail,
      versionState,
      expectedPluginId: resolvedExpectedPluginId,
      zavorthhubFamily,
    };
  });
  if (!resolved.ok) {
    return resolved;
  }
  const { detail, versionState, expectedPluginId, zavorthhubFamily } = resolved;
  const expectedZavorthPackSha256 = resolveZavorthHubZavorthPackArtifactSha256(versionState.zavorthpack);
  const canonicalPackageName = detail.package?.name ?? parsed.name;
  const officialZavorthHubPackage = detail.package
    ? isDefaultOfficialZavorthHubPackage({ baseUrl: params.baseUrl, pkg: detail.package })
    : false;
  logZavorthHubPackageSummary({
    detail,
    version: versionState.version,
    compatibility: versionState.compatibility,
    baseUrl: params.baseUrl,
    logger: params.logger,
  });
  const trustResult =
    officialZavorthHubPackage && !params.requireZavorthHubTrust
      ? null
      : await checkZavorthHubPackageTrust({
          subject: { kind: "plugin", packageName: canonicalPackageName },
          version: versionState.version,
          baseUrl: params.baseUrl,
          token: params.token,
          timeoutMs: params.timeoutMs,
          logger: params.logger,
          mode: params.mode,
        });
  if (trustResult && !trustResult.ok) {
    return trustResult;
  }
  if (
    (params.mode !== "update" || params.confirmOnUpdate) &&
    params.confirmInstall &&
    !(await params.confirmInstall(trustResult?.warning))
  ) {
    return buildZavorthHubInstallFailure("Install cancelled.");
  }
  if (!versionState.verification && !expectedZavorthPackSha256) {
    return buildZavorthHubInstallFailure(
      `ZavorthHub package "${canonicalPackageName}@${versionState.version}" does not expose a downloadable plugin artifact yet. Use "npm:${canonicalPackageName}@${versionState.version}" for launch installs while ZavorthHub artifact routing is being rolled out.`,
      ZAVORTHHUB_INSTALL_ERROR_CODE.ARTIFACT_UNAVAILABLE,
    );
  }
  const releaseLabel = formatZavorthHubReleaseLabel(canonicalPackageName, versionState.version);

  let archive;
  params.logger?.info?.(
    `Downloading ${detail.package?.family === "bundle-plugin" ? "bundle" : "plugin"} ${releaseLabel} from ZavorthHub…`,
  );
  try {
    archive = await withInstallActivity(params.logger, "download", () =>
      downloadZavorthHubPackageArchive({
        name: canonicalPackageName,
        version: versionState.version,
        artifact: expectedZavorthPackSha256 ? "zavorthpack" : "archive",
        baseUrl: params.baseUrl,
        token: params.token,
        timeoutMs: params.timeoutMs,
      }),
    );
  } catch (error) {
    if (isZavorthHubArtifactDownloadPolicyBlock(error)) {
      return buildZavorthHubInstallFailure(
        `ZavorthHub blocked artifact download for "${canonicalPackageName}@${versionState.version}"; install was not started. ${formatErrorMessage(error)}`,
        ZAVORTHHUB_INSTALL_ERROR_CODE.ZAVORTHHUB_DOWNLOAD_BLOCKED,
        undefined,
        versionState.version,
      );
    }
    // Fix-me(zavorthhub): remove this npm hint once ZavorthHub ZavorthPack artifact
    // routing is live for official package installs.
    const downloadErrorMessage = formatErrorMessage(error);
    return buildZavorthHubInstallFailure(
      expectedZavorthPackSha256 && error instanceof ZavorthHubRequestError
        ? `ZavorthHub artifact download for "${canonicalPackageName}@${versionState.version}" is not available yet (${downloadErrorMessage}). Use "npm:${canonicalPackageName}@${versionState.version}" for launch installs while ZavorthHub artifact routing is being rolled out.`
        : downloadErrorMessage,
      expectedZavorthPackSha256 &&
        error instanceof ZavorthHubRequestError &&
        error.status === 404 &&
        error.requestPath.endsWith("/artifact/download")
        ? ZAVORTHHUB_INSTALL_ERROR_CODE.ARTIFACT_DOWNLOAD_UNAVAILABLE
        : error instanceof ZavorthHubRequestError
          ? ZAVORTHHUB_INSTALL_ERROR_CODE.ARTIFACT_UNAVAILABLE
          : undefined,
    );
  }
  try {
    let verification: ExtractedArchiveVerification<ZavorthHubInstallFailure> | undefined;
    if (expectedIntegrity && archive.integrity !== expectedIntegrity) {
      return buildZavorthHubInstallFailure(
        `ZavorthHub archive integrity mismatch for "${releaseLabel}": expected ${expectedIntegrity}, got ${archive.integrity}.`,
        ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
      );
    }
    if (expectedZavorthPackSha256) {
      const expectedZavorthPackIntegrity = normalizeZavorthHubSha256Integrity(expectedZavorthPackSha256);
      const expectedNpmIntegrity = normalizeOptionalString(versionState.zavorthpack?.npmIntegrity);
      if (
        archive.artifact !== "zavorthpack" ||
        archive.zavorthpackHeaderSha256 !== expectedZavorthPackSha256 ||
        archive.sha256Hex !== expectedZavorthPackSha256 ||
        archive.integrity !== expectedZavorthPackIntegrity
      ) {
        return buildZavorthHubInstallFailure(
          `ZavorthHub ZavorthPack integrity mismatch for "${releaseLabel}": expected ${expectedZavorthPackSha256}, got ${archive.sha256Hex}.`,
          ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
      if (expectedNpmIntegrity && archive.npmIntegrity !== expectedNpmIntegrity) {
        return buildZavorthHubInstallFailure(
          `ZavorthHub ZavorthPack npm integrity mismatch for "${releaseLabel}": expected ${expectedNpmIntegrity}, got ${archive.npmIntegrity ?? "unknown"}.`,
          ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
      const expectedNpmShasum = normalizeOptionalString(versionState.zavorthpack?.npmShasum);
      if (expectedNpmShasum && archive.npmShasum !== expectedNpmShasum) {
        return buildZavorthHubInstallFailure(
          `ZavorthHub ZavorthPack npm shasum mismatch for "${releaseLabel}": expected ${expectedNpmShasum}, got ${archive.npmShasum ?? "unknown"}.`,
          ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
    } else if (versionState.verification?.kind === "archive-integrity") {
      if (archive.integrity !== versionState.verification.integrity) {
        return buildZavorthHubInstallFailure(
          `ZavorthHub archive integrity mismatch for "${releaseLabel}": expected ${versionState.verification.integrity}, got ${archive.integrity}.`,
          ZAVORTHHUB_INSTALL_ERROR_CODE.ARCHIVE_INTEGRITY_MISMATCH,
        );
      }
    } else if (versionState.verification) {
      const files = versionState.verification.files;
      const archiveEntries = new Map<string, ArchiveEntryKind>();
      verification = {
        limits: ZAVORTHHUB_ARCHIVE_LIMITS,
        entryFilter: (entry) => {
          if (entry.kind !== "directory") {
            archiveEntries.set(entry.path, entry.kind);
          }
          return "extract";
        },
        onExtractionError: mapZavorthHubArchiveReadFailure,
        verify: async (extractDir) => {
          const result = await verifyZavorthHubExtractedFiles({
            extractDir,
            archiveEntries,
            packageName: canonicalPackageName,
            packageVersion: versionState.version,
            files,
          });
          if (!result.ok) {
            return result;
          }
          const validatedPaths = files
            .map((file) => file.path)
            .toSorted()
            .join(", ");
          const validatedGeneratedPaths =
            result.validatedGeneratedPaths.length > 0
              ? ` Validated generated metadata files present in archive: ${result.validatedGeneratedPaths.join(", ")} (JSON parse plus slug/version match only).`
              : "";
          params.logger?.warn?.(
            `ZavorthHub package "${releaseLabel}" is missing sha256hash; falling back to files[] verification. Validated files: ${validatedPaths}.${validatedGeneratedPaths}`,
          );
          return null;
        },
      };
    }
    const zavorthhubRegistry = resolveZavorthHubBaseUrl(params.baseUrl);
    const zavorthhubAuthority = isDefaultZavorthHubBaseUrl(params.baseUrl) ? "zavorth" : "third-party";
    const installResult = await installPluginFromArchive<ZavorthHubInstallFailure>(
      copyPluginInstallTransactionRequest(params, {
        archivePath: archive.archivePath,
        verification,
        onInstallPolicyWarning: params.onInstallPolicyWarning,
        trustedSourceLinkedOfficialInstall: officialZavorthHubPackage,
        config: params.config,
        logger: params.logger,
        mode: params.mode,
        extensionsDir: params.extensionsDir,
        timeoutMs: params.timeoutMs,
        workTimeoutMs: params.workTimeoutMs,
        dryRun: params.dryRun,
        expectedPluginId,
        beforePersistentApply: params.beforePersistentApply,
        onPluginArtifactInspect: params.onPluginArtifactInspect,
        onBeforePluginArtifactCommit: params.onBeforePluginArtifactCommit
          ? (artifact) =>
              params.onBeforePluginArtifactCommit!({
                ...artifact,
                sourceRecord: {
                  source: "zavorthhub",
                  spec: params.spec,
                  zavorthhubUrl: zavorthhubRegistry,
                  zavorthhubPackage: canonicalPackageName,
                  zavorthhubChannel: detail.package!.channel,
                  integrity: archive.integrity,
                },
              })
          : undefined,
        installPolicyRequest: {
          kind: "plugin-archive",
          requestedSpecifier: params.spec,
          source: {
            kind: "zavorthhub",
            authority: officialZavorthHubPackage ? "official" : zavorthhubAuthority,
            mutable: false,
            network: true,
          },
        },
      }),
    );
    if (!installResult.ok) {
      return installResult;
    }

    const pkg = detail.package!;
    const zavorthpackFields = normalizeZavorthHubZavorthPackInstallFields(versionState.zavorthpack);
    const observedZavorthPackArtifactFields =
      archive.artifact === "zavorthpack"
        ? ({
            artifactKind: "npm-pack",
            artifactFormat: "tgz",
            ...(archive.npmIntegrity ? { npmIntegrity: archive.npmIntegrity } : {}),
            ...(archive.npmShasum ? { npmShasum: archive.npmShasum } : {}),
            ...(archive.npmTarballName ? { npmTarballName: archive.npmTarballName } : {}),
          } satisfies Partial<ZavorthHubPluginInstallRecordFields>)
        : ({
            artifactKind: "legacy-zip",
            artifactFormat: "zip",
          } satisfies Partial<ZavorthHubPluginInstallRecordFields>);
    const expectedTarballName = normalizeOptionalString(versionState.zavorthpack?.npmTarballName);
    return {
      ...installResult,
      ...(trustResult?.warning ? { warning: trustResult.warning } : {}),
      packageName: canonicalPackageName,
      zavorthhub: {
        source: "zavorthhub",
        zavorthhubUrl: zavorthhubRegistry,
        zavorthhubPackage: canonicalPackageName,
        zavorthhubFamily,
        zavorthhubChannel: pkg.channel,
        version: installResult.version ?? versionState.version,
        // For fallback installs this is the observed download digest, not a
        // server-attested sha256hash from ZavorthHub version metadata.
        integrity: archive.integrity,
        resolvedAt: new Date().toISOString(),
        ...zavorthpackFields,
        ...observedZavorthPackArtifactFields,
        ...(trustResult ? trustResult.trustInstallRecordFields : {}),
        ...(expectedTarballName && !archive.npmTarballName
          ? { npmTarballName: expectedTarballName }
          : {}),
      },
    };
  } finally {
    await archive.cleanup().catch((error: unknown) => {
      params.logger?.warn?.(
        `Failed to remove temporary ZavorthHub archive: ${formatErrorMessage(error)}`,
      );
    });
  }
}
/* oxlint-disable max-lines -- TODO: split this grandfathered oversized file. */
