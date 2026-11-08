import { isRecord as isJsonObject } from "@zavorth/normalization-core/record-coerce";
import { normalizeOptionalString } from "@zavorth/normalization-core/string-coerce";
import type { ExternalPluginCompatibility } from "../../packages/plugin-package-contract/src/index.js";
import {
  ZavorthHubRequestError,
  fetchZavorthHubJson,
  readZavorthHubStringField,
  readRequiredZavorthHubBooleanField,
  readRequiredZavorthHubStringArrayField,
  readRequiredZavorthHubStringField,
  type ZavorthHubFetchOptions,
} from "./zavorthhub-client.js";
import { reportZavorthHubInstallTelemetry } from "./zavorthhub-telemetry.js";

export type ZavorthHubPackageFamily = "skill" | "code-plugin" | "bundle-plugin" | "template";
export type ZavorthHubPackageChannel = "official" | "community" | "private";
export type ZavorthHubPackageCompatibility = ExternalPluginCompatibility;
type ZavorthHubPackageHostTarget = {
  os?: string | null;
  arch?: string | null;
  libc?: string | null;
  key?: string | null;
};
type ZavorthHubPackageEnvironmentSummary = {
  requiresLocalDesktop?: boolean;
  requiresBrowser?: boolean;
  requiresAudioDevice?: boolean;
  requiresNetwork?: boolean;
  requiresExternalServices?: string[];
  requiresOsPermissions?: string[];
  supportsRemoteHost?: boolean;
  knownUnsupported?: string[];
};
export type ZavorthHubPackageArtifactSummary = {
  kind?: string | null;
  sha256?: string | null;
  size?: number | null;
  format?: string | null;
  npmIntegrity?: string | null;
  npmShasum?: string | null;
  npmTarballName?: string | null;
  npmUnpackedSize?: number | null;
  npmFileCount?: number | null;
  downloadUrl?: string | null;
  tarballUrl?: string | null;
  legacyDownloadUrl?: string | null;
};
type ZavorthHubArtifactScanState =
  | "pending"
  | "clean"
  | "suspicious"
  | "malicious"
  | "not-run"
  | (string & {});
type ZavorthHubArtifactModerationState = "approved" | "quarantined" | "revoked" | (string & {});
export type ZavorthHubPackageSecurityTrust = {
  scanStatus?: ZavorthHubArtifactScanState | null;
  moderationState?: ZavorthHubArtifactModerationState | null;
  blockedFromDownload: boolean;
  reasons: string[];
  pending: boolean;
  stale: boolean;
};
export type ZavorthHubResolvedArtifact =
  | {
      kind: "npm-pack";
      sha256?: string | null;
      size?: number | null;
      format?: "tgz" | (string & {});
      downloadUrl?: string | null;
      npmIntegrity: string;
      npmShasum?: string | null;
    }
  | {
      source: "zavorthhub";
      artifactKind: "legacy-zip";
      packageName: string;
      version: string;
      downloadUrl?: string | null;
      artifactSha256?: string | null;
      scanState?: ZavorthHubArtifactScanState | null;
      moderationState?: ZavorthHubArtifactModerationState | null;
    }
  | {
      source: "zavorthhub";
      artifactKind: "npm-pack";
      packageName: string;
      version: string;
      downloadUrl?: string | null;
      npmIntegrity: string;
      npmShasum?: string | null;
      artifactSha256?: string | null;
      scanState?: ZavorthHubArtifactScanState | null;
      moderationState?: ZavorthHubArtifactModerationState | null;
    };
export type ZavorthHubPackageArtifactResolverResponse = {
  package?: {
    name?: string | null;
    displayName?: string | null;
    family?: ZavorthHubPackageFamily | (string & {}) | null;
  } | null;
  version?:
    | ({
        version?: string | null;
        createdAt?: number | null;
        changelog?: string | null;
        distTags?: string[];
        files?: unknown[];
        sha256hash?: string | null;
        compatibility?: ZavorthHubPackageCompatibility | null;
        artifact?: ZavorthHubPackageArtifactSummary | null;
        zavorthpack?: ZavorthHubPackageZavorthPackSummary | null;
      } & Record<string, unknown>)
    | string
    | null;
  artifact?: ZavorthHubResolvedArtifact | null;
};
export type ZavorthHubPackageSecurityResponse = {
  package?: {
    name?: string | null;
    displayName?: string | null;
    family?: ZavorthHubPackageFamily | (string & {}) | null;
  } | null;
  release?: {
    id?: string | null;
    version?: string | null;
    artifactKind?: string | null;
    artifactSha256?: string | null;
    npmIntegrity?: string | null;
    npmShasum?: string | null;
  } | null;
  overview: string;
  verdict?: string;
  securityAuditUrl: string;
  trust: ZavorthHubPackageSecurityTrust;
};
export type ZavorthHubPackageZavorthPackSummary = {
  available: boolean;
  specVersion?: number | null;
  format?: string | null;
  sha256?: string | null;
  size?: number | null;
  fileCount?: number | null;
  manifestSha256?: string | null;
  npmIntegrity?: string | null;
  npmShasum?: string | null;
  npmTarballName?: string | null;
  builtAt?: number | null;
  buildVersion?: string | null;
  hostTargets?: ZavorthHubPackageHostTarget[];
  environment?: ZavorthHubPackageEnvironmentSummary | null;
  runtimeBundles?: unknown[];
};
type ZavorthHubTemplateManifestSummary = {
  schemaVersion: 1;
  agent: { id: string; name?: string; description?: string };
  workspace: { bootstrapFiles: string[]; fileCount: number };
  packages: { skillCount: number; pluginCount: number };
  profiles?: { count: number; hasZavorth: boolean };
  extensions?: { count: number };
  mcpServerCount: number;
  cronJobCount: number;
};
export type ZavorthHubPackageListItem = {
  name: string;
  displayName: string;
  family: ZavorthHubPackageFamily;
  runtimeId?: string | null;
  channel: ZavorthHubPackageChannel;
  isOfficial: boolean;
  summary?: string | null;
  icon?: string | null;
  ownerHandle?: string | null;
  ownerOfficial?: boolean;
  createdAt: number;
  updatedAt: number;
  latestVersion?: string | null;
  featuredAt?: number;
  capabilityTags?: string[];
  executesCode?: boolean;
  verificationTier?: string | null;
  stats?: {
    downloads?: number;
    installs?: number;
    stars?: number;
    versions?: number;
  } | null;
  zavorthpackAvailable?: boolean;
  hostTargetKeys?: string[];
  environmentFlags?: string[];
  artifact?: ZavorthHubPackageArtifactSummary | null;
  zavorthpack?: ZavorthHubPackageZavorthPackSummary;
};
export type ZavorthHubPackageListResponse = {
  items: ZavorthHubPackageListItem[];
  nextCursor: string | null;
};
export type ZavorthHubPackageDetail = {
  package:
    | (ZavorthHubPackageListItem & {
        tags?: Record<string, string>;
        compatibility?: ZavorthHubPackageCompatibility | null;
        capabilities?: {
          executesCode?: boolean;
          runtimeId?: string;
          capabilityTags?: string[];
          bundleFormat?: string;
          hostTargets?: string[];
          pluginKind?: string;
          channels?: string[];
          providers?: string[];
          hooks?: string[];
          bundledSkills?: string[];
        } | null;
        verification?: {
          tier?: string;
          scope?: string;
          summary?: string;
          sourceRepo?: string;
          sourceCommit?: string;
          hasProvenance?: boolean;
          scanStatus?: string;
        } | null;
        scanStatus?: string | null;
        templateManifestSummary?: ZavorthHubTemplateManifestSummary | null;
      })
    | null;
  owner?: {
    handle?: string | null;
    displayName?: string | null;
    image?: string | null;
    official?: boolean;
  } | null;
};

export type ZavorthHubPackageVersion = {
  package: {
    name: string;
    displayName: string;
    family: ZavorthHubPackageFamily;
  } | null;
  version: {
    version: string;
    createdAt: number;
    changelog: string;
    icon?: string | null;
    distTags?: string[];
    files?: Array<{
      path: string;
      size?: number;
      sha256: string;
      contentType?: string;
    }>;
    sha256hash?: string | null;
    compatibility?: ZavorthHubPackageCompatibility | null;
    capabilities?: NonNullable<ZavorthHubPackageDetail["package"]>["capabilities"];
    verification?: NonNullable<ZavorthHubPackageDetail["package"]>["verification"];
    artifact?: ZavorthHubPackageArtifactSummary | null;
    zavorthpack?: ZavorthHubPackageZavorthPackSummary;
    templateManifestSummary?: ZavorthHubTemplateManifestSummary | null;
  } | null;
};

export type ZavorthHubPackageSearchResult = {
  score: number;
  package: ZavorthHubPackageListItem;
};

function parseOptionalSecurityPackage(value: unknown): ZavorthHubPackageSecurityResponse["package"] {
  if (value === undefined || value === null) {
    return value;
  }
  if (!isJsonObject(value)) {
    throw new Error(
      "Malformed ZavorthHub security response: expected package to be an object or null.",
    );
  }
  const result: NonNullable<ZavorthHubPackageSecurityResponse["package"]> = {};
  for (const field of ["name", "displayName", "family"] as const) {
    const parsed = readZavorthHubStringField(value, field, "security package");
    if (parsed !== undefined) {
      result[field] = parsed;
    }
  }
  return result;
}

function parseOptionalSecurityRelease(value: unknown): ZavorthHubPackageSecurityResponse["release"] {
  if (value === undefined || value === null) {
    return value;
  }
  if (!isJsonObject(value)) {
    throw new Error(
      "Malformed ZavorthHub security response: expected release to be an object or null.",
    );
  }
  const result: NonNullable<ZavorthHubPackageSecurityResponse["release"]> = {};
  const releaseId = readZavorthHubStringField(value, "releaseId", "security release");
  const legacyId = readZavorthHubStringField(value, "id", "security release");
  const version = readZavorthHubStringField(value, "version", "security release");
  const id = releaseId ?? legacyId;
  if (id !== undefined) {
    result.id = id;
  }
  if (version !== undefined) {
    result.version = version;
  }
  for (const field of ["artifactKind", "artifactSha256", "npmIntegrity", "npmShasum"] as const) {
    const parsed = readZavorthHubStringField(value, field, "security release");
    if (parsed !== undefined) {
      result[field] = parsed;
    }
  }
  return result;
}

export function parseZavorthHubPackageSecurityResponse(
  value: unknown,
): ZavorthHubPackageSecurityResponse {
  if (!isJsonObject(value)) {
    throw new Error("Malformed ZavorthHub security response: expected an object.");
  }
  const trust = value.trust;
  if (!isJsonObject(trust)) {
    throw new Error("Malformed ZavorthHub security response: expected trust to be an object.");
  }
  const parsedTrust: ZavorthHubPackageSecurityTrust = {
    blockedFromDownload: readRequiredZavorthHubBooleanField(
      trust,
      "blockedFromDownload",
      "security trust",
    ),
    reasons: readRequiredZavorthHubStringArrayField(trust, "reasons", "security trust"),
    pending: readRequiredZavorthHubBooleanField(trust, "pending", "security trust"),
    stale: readRequiredZavorthHubBooleanField(trust, "stale", "security trust"),
  };
  const scanStatus = readZavorthHubStringField(trust, "scanStatus", "security trust");
  const moderationState = readZavorthHubStringField(trust, "moderationState", "security trust");
  if (scanStatus !== undefined) {
    parsedTrust.scanStatus = scanStatus;
  }
  if (moderationState !== undefined) {
    parsedTrust.moderationState = moderationState;
  }
  const result: ZavorthHubPackageSecurityResponse = {
    overview: readRequiredZavorthHubStringField(value, "overview", "security response"),
    securityAuditUrl: readRequiredZavorthHubStringField(
      value,
      "securityAuditUrl",
      "security response",
    ),
    trust: parsedTrust,
  };
  const parsedPackage = parseOptionalSecurityPackage(value.package);
  const verdict = readZavorthHubStringField(value, "verdict", "security response");
  if (verdict) {
    result.verdict = verdict;
  }
  const parsedRelease = parseOptionalSecurityRelease(value.release);
  if (parsedPackage !== undefined) {
    result.package = parsedPackage;
  }
  if (parsedRelease !== undefined) {
    result.release = parsedRelease;
  }
  return result;
}

export async function fetchZavorthHubPackageDetail(
  params: ZavorthHubFetchOptions & {
    name: string;
  },
): Promise<ZavorthHubPackageDetail> {
  return await fetchZavorthHubJson<ZavorthHubPackageDetail>({
    baseUrl: params.baseUrl,
    path: `/api/v1/packages/${encodeURIComponent(params.name)}`,
    token: params.token,
    timeoutMs: params.timeoutMs,
    signal: params.signal,
  });
}

/** An older registry can decline the bounded overview without hiding upstream failures. */
export async function fetchZavorthHubTemplatesOverview(
  params: ZavorthHubFetchOptions & { limit?: number },
): Promise<unknown> {
  try {
    return await fetchZavorthHubJson<unknown>({
      ...params,
      path: "/api/v1/templates/overview",
      search: { limit: String(params.limit ?? 8) },
    });
  } catch (error) {
    if (error instanceof ZavorthHubRequestError && error.status === 404) {
      return { complete: false };
    }
    throw error;
  }
}

export async function listZavorthHubPackages(
  params: ZavorthHubFetchOptions & {
    family?: ZavorthHubPackageFamily;
    isOfficial?: boolean;
    category?: string;
    featured?: boolean;
    limit?: number;
    cursor?: string;
  },
): Promise<ZavorthHubPackageListResponse> {
  const result = await fetchZavorthHubJson<ZavorthHubPackageListResponse>({
    baseUrl: params.baseUrl,
    path: "/api/v1/packages",
    token: params.token,
    timeoutMs: params.timeoutMs,
    signal: params.signal,
    search: {
      family: params.family,
      isOfficial: params.isOfficial === undefined ? undefined : String(params.isOfficial),
      category: params.category,
      featured: params.featured ? "true" : undefined,
      limit: params.limit === undefined ? undefined : String(params.limit),
      cursor: params.cursor,
    },
  });
  if (
    !isJsonObject(result) ||
    !Array.isArray(result.items) ||
    !result.items.every(isJsonObject) ||
    (result.nextCursor !== null && typeof result.nextCursor !== "string")
  ) {
    throw new Error("Malformed ZavorthHub package list response.");
  }
  return result;
}

export async function fetchZavorthHubPackageVersion(
  params: ZavorthHubFetchOptions & {
    name: string;
    version: string;
  },
): Promise<ZavorthHubPackageVersion> {
  return await fetchZavorthHubJson<ZavorthHubPackageVersion>({
    baseUrl: params.baseUrl,
    path: `/api/v1/packages/${encodeURIComponent(params.name)}/versions/${encodeURIComponent(
      params.version,
    )}`,
    token: params.token,
    timeoutMs: params.timeoutMs,
    signal: params.signal,
  });
}

export async function fetchZavorthHubPackageArtifact(
  params: ZavorthHubFetchOptions & {
    name: string;
    version: string;
  },
): Promise<ZavorthHubPackageArtifactResolverResponse> {
  return await fetchZavorthHubJson<ZavorthHubPackageArtifactResolverResponse>({
    baseUrl: params.baseUrl,
    path: `/api/v1/packages/${encodeURIComponent(params.name)}/versions/${encodeURIComponent(
      params.version,
    )}/artifact`,
    token: params.token,
    timeoutMs: params.timeoutMs,
    signal: params.signal,
  });
}

export async function fetchZavorthHubPackageSecurity(
  params: ZavorthHubFetchOptions & {
    name: string;
    version: string;
  },
): Promise<ZavorthHubPackageSecurityResponse> {
  const response = await fetchZavorthHubJson<unknown>({
    baseUrl: params.baseUrl,
    path: `/api/v1/packages/${encodeURIComponent(params.name)}/versions/${encodeURIComponent(
      params.version,
    )}/security`,
    token: params.token,
    timeoutMs: params.timeoutMs,
    signal: params.signal,
  });
  return parseZavorthHubPackageSecurityResponse(response);
}

export async function searchZavorthHubPackages(
  params: ZavorthHubFetchOptions & {
    query: string;
    family?: ZavorthHubPackageFamily;
    isOfficial?: boolean;
    category?: string;
    limit?: number;
  },
): Promise<ZavorthHubPackageSearchResult[]> {
  const result = await fetchZavorthHubJson<{ results: ZavorthHubPackageSearchResult[] }>({
    baseUrl: params.baseUrl,
    path: "/api/v1/packages/search",
    token: params.token,
    timeoutMs: params.timeoutMs,
    signal: params.signal,
    search: {
      q: params.query.trim(),
      family: params.family,
      isOfficial: params.isOfficial === undefined ? undefined : String(params.isOfficial),
      category: params.category,
      limit: params.limit ? String(params.limit) : undefined,
    },
  });
  return result.results ?? [];
}

export async function reportZavorthHubPluginInstallTelemetry(
  params: ZavorthHubFetchOptions & {
    packageName: string;
    version?: string | null;
  },
): Promise<void> {
  return await reportZavorthHubInstallTelemetry(params, () => {
    const packageName = normalizeOptionalString(params.packageName);
    return packageName
      ? {
          event: "plugin_install",
          packageName,
          version: params.version ?? undefined,
        }
      : undefined;
  });
}

export function resolveLatestVersionFromPackage(detail: ZavorthHubPackageDetail): string | null {
  return detail.package?.latestVersion ?? detail.package?.tags?.latest ?? null;
}
