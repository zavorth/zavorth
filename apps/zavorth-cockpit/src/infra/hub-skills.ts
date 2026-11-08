import type { SkillsDetailResult } from "@zavorth/gateway-protocol";
import { isRecord } from "@zavorth/normalization-core/record-coerce";
import { normalizeOptionalString } from "@zavorth/normalization-core/string-coerce";
import type { SchemaContract } from "../../packages/gateway-protocol/src/schema-contract.js";
import type { SkillsSearchResult } from "../../packages/gateway-protocol/src/schema/skills-search.js";
import {
  ZavorthHubRequestError,
  createZavorthHubError,
  decodeZavorthHubResponseBody,
  fetchZavorthHubJson,
  parseZavorthHubJsonBody,
  readZavorthHubBytes,
  readZavorthHubBooleanField,
  readZavorthHubStringField,
  readRequiredZavorthHubStringField,
  readRequiredZavorthHubNumberField,
  withZavorthHubResponse,
  resolveZavorthHubBaseUrl,
  resolveZavorthHubImageUrl,
  type ZavorthHubFetchOptions,
} from "./zavorthhub-client.js";
import { reportZavorthHubInstallTelemetry } from "./zavorthhub-telemetry.js";

const SKILL_CARD_MAX_BYTES = 256 * 1024;
// Full scanner evidence can exceed the metadata reader's 16 MiB cap.
const SKILL_VERIFICATION_MAX_BYTES = 64 * 1024 * 1024;

export const ZAVORTHHUB_SKILLS_SH_TRUST_STATE = "not-scanned-by-zavorthhub" as const;
export const ZAVORTHHUB_SKILLS_SH_TRUST_LABEL = "Not scanned by ZavorthHub" as const;
/** Marks a reference ZavorthHub resolves from an external source it never scanned. */
export const ZAVORTHHUB_SKILLS_SH_REF_PREFIX = "skills-sh:" as const;
export type ZavorthHubSkillsShTrustState = typeof ZAVORTHHUB_SKILLS_SH_TRUST_STATE;

export type ZavorthHubSkillSearchResult = SchemaContract<SkillsSearchResult["results"][number]>;

/** Source variants ZavorthHub resolves search results from. Anything else is unidentifiable. */
const ZAVORTHHUB_NATIVE_SOURCE_KIND = "zavorthhub";
const ZAVORTHHUB_SKILLS_SH_SOURCE_KIND = "skills-sh";
const ZAVORTHHUB_SUPPORTED_INSTALL_KINDS = new Set(["zavorthhub", "github", "skills-sh"]);

/**
 * Wire shape of one `/api/v1/search` row. ZavorthHub reports each result's origin under `install`,
 * never as a flat `installRef`, so the mapping below is what keeps search identity honest.
 */
type ZavorthHubSkillSearchWireEntry = Omit<
  ZavorthHubSkillSearchResult,
  "registry" | "installRef" | "installOnly" | "trustState"
> & {
  source?: string | null;
  install?: { kind?: string | null; reference?: string | null } | null;
};

type ZavorthHubSkillTrendingWireEntry = Pick<
  ZavorthHubSkillSearchWireEntry,
  "slug" | "displayName" | "source" | "install" | "official"
> & {
  summary?: string | null;
  publisher?: { handle?: string | null } | null;
  metrics?: { updatedAt?: number | null };
};

export type ZavorthHubSkillDetail = SkillsDetailResult;

export type ZavorthHubSkillInstallResolutionResponse =
  | {
      ok: true;
      slug: string;
      channel?: string | null;
      isOfficial?: boolean | null;
      installKind: "archive";
      archive: {
        version: string;
        downloadUrl: string;
        channel?: string | null;
        isOfficial?: boolean | null;
      };
    }
  | {
      ok: true;
      slug: string;
      channel?: string | null;
      isOfficial?: boolean | null;
      installKind: "github";
      trust?: {
        state: ZavorthHubSkillsShTrustState;
      };
      /** Commit-pinned source approved by ZavorthHub's install resolver policy. */
      github: {
        repo: string;
        path: string;
        commit: string;
        contentHash: string;
        sourceUrl: string;
      };
    }
  | {
      ok: false;
      slug: string;
      reason: string;
      message: string;
      status: number;
    };

type ZavorthHubSkillVerificationDecision = "pass" | "fail" | (string & {});

export type ZavorthHubSkillVerificationResponse = {
  schema: "zavorthhub.skill.verify.v1";
  ok: boolean;
  decision: ZavorthHubSkillVerificationDecision;
  reasons: string[];
  slug?: string | null;
  displayName?: string | null;
  pageUrl?: string | null;
  publisherHandle?: string | null;
  publisherDisplayName?: string | null;
  createdAt?: number | null;
  skill: unknown;
  publisher: unknown;
  version: unknown;
  card: unknown;
  artifact: unknown;
  provenance: unknown;
  security: unknown;
  signature: unknown;
};

type ZavorthHubSkillSecurityVerdictRequestItem = {
  slug: string;
  ownerHandle?: string;
  version: string;
};

export type ZavorthHubSkillSecurityVerdictItem = {
  ok: boolean;
  decision: ZavorthHubSkillVerificationDecision;
  reasons: string[];
  requestedSlug: string;
  requestedOwnerHandle?: string;
  requestedVersion: string;
  slug?: string | null;
  version?: string | null;
  displayName?: string | null;
  publisherHandle?: string | null;
  publisherDisplayName?: string | null;
  createdAt?: number | null;
  checkedAt?: number | null;
  skillUrl?: string | null;
  overview?: string | null;
  securityAuditUrl?: string | null;
  security?: unknown;
  error?: {
    code?: string;
    message?: string;
  };
};

type ZavorthHubSkillSecurityVerdictsResponse = {
  schema: "zavorthhub.skill.security-verdicts.v1";
  items: ZavorthHubSkillSecurityVerdictItem[];
};

function buildVersionOrTagSearch(params: {
  version?: string;
  tag?: string;
  ownerHandle?: string;
}): { version?: string; tag?: string; ownerHandle?: string } | undefined {
  const version = normalizeOptionalString(params.version);
  const ownerHandle = normalizeOptionalString(params.ownerHandle);
  const tag = version ? undefined : normalizeOptionalString(params.tag);
  const selection = version ? { version } : tag ? { tag } : undefined;
  return selection || ownerHandle
    ? { ...selection, ...(ownerHandle ? { ownerHandle } : {}) }
    : undefined;
}

export async function searchZavorthHubSkills(
  params: ZavorthHubFetchOptions & {
    query: string;
    limit?: number;
  },
): Promise<ZavorthHubSkillSearchResult[]> {
  const registry = resolveZavorthHubBaseUrl(params.baseUrl);
  const query = params.query.trim();
  const request = {
    ...params,
    baseUrl: registry,
  };
  let entries: ZavorthHubSkillSearchWireEntry[];
  if (query) {
    const result = await fetchZavorthHubJson<{ results: ZavorthHubSkillSearchWireEntry[] }>({
      ...request,
      path: "/api/v1/search",
      search: { q: query, limit: params.limit ? String(params.limit) : undefined },
    });
    entries = result.results ?? [];
  } else {
    const result = await fetchZavorthHubJson<{ items: ZavorthHubSkillTrendingWireEntry[] }>({
      ...request,
      path: "/api/v1/trending",
      search: { kind: "skills", limit: String(Math.min(params.limit ?? 20, 100)) },
    });
    // Trending owns ordering and publisher identity; the plain skills list has no publisher.
    // Both feeds enter the same source-qualified mapping before detail or install is offered.
    entries = (result.items ?? []).map((entry) => ({
      score: 0,
      slug: entry.slug,
      displayName: entry.displayName,
      summary: entry.summary ?? undefined,
      source: entry.source,
      install: entry.install,
      official: entry.official,
      ownerHandle: entry.publisher?.handle,
      updatedAt: entry.metrics?.updatedAt ?? undefined,
    }));
  }
  return entries.flatMap((entry) => mapZavorthHubSkillSearchEntry(entry, registry));
}

export async function fetchZavorthHubSkillCatalog(
  params: ZavorthHubFetchOptions & {
    query?: string;
    feed?: "catalog" | "trending";
    officialOnly?: boolean;
    cursor?: string;
    limit?: number;
  },
): Promise<{ items: ZavorthHubSkillSearchResult[]; nextCursor?: string }> {
  const query = params.query?.trim();
  if (query && params.cursor) {
    throw new Error("ZavorthHub skill search does not support a cursor.");
  }
  const registry = resolveZavorthHubBaseUrl(params.baseUrl);
  const trending = !query && params.feed === "trending";
  const result = await fetchZavorthHubJson<unknown>({
    ...params,
    baseUrl: registry,
    path: query ? "/api/v1/packages/search" : trending ? "/api/v1/trending" : "/api/v1/packages",
    search: {
      ...(trending
        ? { kind: "skills" }
        : {
            family: "skill",
            ...(query ? { q: query } : { sort: "downloads" }),
            isOfficial: params.officialOnly ? "true" : undefined,
          }),
      limit: String(Math.min(params.limit ?? 100, 100)),
      cursor: params.cursor,
    },
  });
  const rows = isRecord(result) ? result[query ? "results" : "items"] : undefined;
  if (!isRecord(result) || !Array.isArray(rows)) {
    throw new Error("Malformed ZavorthHub skill catalog: expected a result array.");
  }
  const nextCursor = readZavorthHubStringField(result, "nextCursor", "skill catalog");
  const entries = rows.map((row, index): ZavorthHubSkillSearchWireEntry => {
    const context = `skill catalog item ${index}`;
    if (!isRecord(row)) {
      throw new Error(`Malformed ZavorthHub ${context}: expected an object.`);
    }
    const value = query ? row.package : row;
    if (!isRecord(value)) {
      throw new Error(`Malformed ZavorthHub ${context}: expected a package object.`);
    }
    const slug = readRequiredZavorthHubStringField(value, trending ? "slug" : "name", context);
    const displayName = readRequiredZavorthHubStringField(value, "displayName", context);
    const official = readZavorthHubBooleanField(value, trending ? "official" : "isOfficial", context);
    const summary = readZavorthHubStringField(value, "summary", context) ?? undefined;
    const icon = readZavorthHubStringField(value, "icon", context);
    const entry = { score: 0, slug, displayName, official, summary, icon };
    if (trending) {
      const publisher = value.publisher;
      const metrics = value.metrics;
      const install = value.install;
      if (
        (publisher !== null && publisher !== undefined && !isRecord(publisher)) ||
        (metrics !== undefined && !isRecord(metrics)) ||
        !isRecord(install)
      ) {
        throw new Error(`Malformed ZavorthHub ${context}: invalid trending identity or metrics.`);
      }
      return Object.assign(entry, {
        source: readRequiredZavorthHubStringField(value, "source", context),
        install: {
          kind: readRequiredZavorthHubStringField(install, "kind", context),
          reference: readRequiredZavorthHubStringField(install, "reference", context),
        },
        ownerHandle: publisher ? readZavorthHubStringField(publisher, "handle", context) : undefined,
        updatedAt: metrics
          ? readRequiredZavorthHubNumberField(metrics, "updatedAt", context)
          : undefined,
      });
    }
    if (value.family !== "skill") {
      throw new Error(`Malformed ZavorthHub ${context}: expected skill family.`);
    }
    entry.score = query ? readRequiredZavorthHubNumberField(row, "score", context) : 0;
    return Object.assign(entry, {
      source: ZAVORTHHUB_NATIVE_SOURCE_KIND,
      ownerHandle: readZavorthHubStringField(value, "ownerHandle", context),
      version: readZavorthHubStringField(value, "latestVersion", context) ?? undefined,
      updatedAt: readRequiredZavorthHubNumberField(value, "updatedAt", context),
    });
  });
  const items = entries.flatMap((entry) => mapZavorthHubSkillSearchEntry(entry, registry));
  if (trending) {
    // Canonical trending combines publisher and listing official status. Bulk discovery
    // needs the listing flag, which only the package metadata endpoint exposes.
    for (let offset = 0; offset < items.length; offset += 4) {
      await Promise.all(
        items.slice(offset, offset + 4).map(async (item) => {
          if (item.installOnly) {
            item.official = undefined;
            return;
          }
          const detail = await fetchZavorthHubJson<unknown>({
            ...params,
            baseUrl: registry,
            path: `/api/v1/packages/${encodeURIComponent(item.slug)}`,
            search: { family: "skill", ownerHandle: item.ownerHandle ?? undefined },
          });
          if (!isRecord(detail) || !isRecord(detail.package)) {
            throw new Error("Malformed ZavorthHub skill listing: expected a package object.");
          }
          // This route resolves packages before skills, even with family=skill.
          const listing = detail.package;
          item.official =
            listing.family === "skill" &&
            listing.name === item.slug &&
            listing.ownerHandle === item.ownerHandle
              ? readZavorthHubBooleanField(listing, "isOfficial", "skill listing")
              : undefined;
        }),
      );
    }
  }
  return { items, ...(nextCursor ? { nextCursor } : {}) };
}

/**
 * Records each result's own source once, here, so no consumer rebuilds it. A row whose source is
 * unknown, or whose external reference is missing, is dropped rather than published under
 * `@owner/slug`: that spelling would point install at a different publisher's skill.
 */
function mapZavorthHubSkillSearchEntry(
  entry: ZavorthHubSkillSearchWireEntry,
  registry: string,
): ZavorthHubSkillSearchResult | [] {
  const { install: _install, source: _source, ...rest } = entry;
  const base = { ...rest, registry, icon: resolveZavorthHubImageUrl(entry.icon, registry) };
  const source = normalizeOptionalString(entry.source);
  const installKind = normalizeOptionalString(entry.install?.kind);
  const reference = normalizeOptionalString(entry.install?.reference);
  // Source identifies the catalog row. Install kind only describes how ZavorthHub will deliver it:
  // native ZavorthHub rows may legitimately be GitHub-backed.
  if (installKind && !ZAVORTHHUB_SUPPORTED_INSTALL_KINDS.has(installKind)) {
    return [];
  }
  switch (source) {
    case ZAVORTHHUB_SKILLS_SH_SOURCE_KIND: {
      // An external row is only installable as itself. Without its own reference there is no
      // identity to install, so the row cannot be offered at all.
      if (!reference?.startsWith(ZAVORTHHUB_SKILLS_SH_REF_PREFIX)) {
        return [];
      }
      return {
        ...base,
        installRef: reference,
        installOnly: true,
        trustState: ZAVORTHHUB_SKILLS_SH_TRUST_STATE,
      };
    }
    case ZAVORTHHUB_NATIVE_SOURCE_KIND: {
      // Native rows report `owner/slug`; this repo's reference grammar is `@owner/slug`. Without
      // a publisher the bare slug answers 409 AMBIGUOUS_SKILL_SLUG for every action.
      const ownerHandle = normalizeOptionalString(entry.ownerHandle);
      return ownerHandle ? { ...base, installRef: `@${ownerHandle}/${entry.slug}` } : [];
    }
    default:
      return [];
  }
}

type ZavorthHubSkillVersionDetail = {
  version: {
    version: string;
    createdAt: number;
    changelog?: string;
    security?: {
      status: string;
      hasWarnings: boolean;
      hasScanResult: boolean;
      checkedAt?: number | null;
      virustotalUrl?: string | null;
      scanners?: { llm?: { summary?: string | null } | null };
    } | null;
  };
};

export async function fetchZavorthHubSkillDetail(
  params: ZavorthHubFetchOptions & {
    slug: string;
    ownerHandle?: string;
    version?: string;
    /** Interactive detail reads include card and release scans; install resolution needs metadata only. */
    includeInspection?: boolean;
  },
): Promise<ZavorthHubSkillDetail> {
  const registry = resolveZavorthHubBaseUrl(params.baseUrl);
  const detail = await fetchZavorthHubJson<ZavorthHubSkillDetail>({
    ...params,
    baseUrl: registry,
    path: `/api/v1/skills/${encodeURIComponent(params.slug)}`,
    search: params.ownerHandle ? { ownerHandle: params.ownerHandle } : undefined,
  });
  if (detail.skill && detail.skill.slug !== params.slug) {
    throw new Error("ZavorthHub returned details for a different skill.");
  }
  if (params.ownerHandle && detail.owner?.handle && detail.owner.handle !== params.ownerHandle) {
    throw new Error("ZavorthHub returned details for a different publisher.");
  }
  if (!params.includeInspection && params.version === undefined) {
    return {
      ...detail,
      skill: detail.skill
        ? { ...detail.skill, icon: resolveZavorthHubImageUrl(detail.skill.icon, registry) }
        : null,
    };
  }
  const ownerHandle = params.ownerHandle ?? detail.owner?.handle ?? undefined;
  const version = normalizeOptionalString(params.version) ?? detail.latestVersion?.version;
  const request = { ...params, baseUrl: registry, ownerHandle, version };
  const warnings: string[] = [];
  // The version endpoint is the owner of release-specific security. Base metadata only
  // describes latest, so it must never be relabeled as requirements for an older release.
  const [release, card] = version
    ? await Promise.allSettled([
        fetchZavorthHubJson<ZavorthHubSkillVersionDetail>({
          ...request,
          path: `/api/v1/skills/${encodeURIComponent(params.slug)}/versions/${encodeURIComponent(version)}`,
          search: ownerHandle ? { ownerHandle } : undefined,
        }),
        fetchZavorthHubSkillCard(request),
      ])
    : [];
  if (release?.status === "rejected") {
    warnings.push(`Selected release details unavailable: ${String(release.reason)}`);
  }
  const returnedVersion = release?.status === "fulfilled" ? release.value.version : undefined;
  const selectedVersion = returnedVersion?.version === version ? returnedVersion : undefined;
  const releaseMismatch = release?.status === "fulfilled" && selectedVersion === undefined;
  if (releaseMismatch) {
    warnings.push("ZavorthHub returned details for a different release.");
  }
  const releaseUnavailable =
    release?.status === "rejected" &&
    release.reason instanceof ZavorthHubRequestError &&
    [404, 410].includes(release.reason.status);
  const security = selectedVersion?.security;
  const validSecurity =
    security &&
    typeof security.status === "string" &&
    security.status.trim().length > 0 &&
    typeof security.hasWarnings === "boolean" &&
    typeof security.hasScanResult === "boolean";
  const isLatest = version !== undefined && version === detail.latestVersion?.version;
  const canUseLatest = isLatest && !releaseUnavailable && !releaseMismatch;
  const displayRelease = selectedVersion ?? (canUseLatest ? detail.latestVersion : undefined);
  return {
    ...detail,
    registry,
    source: "zavorthhub",
    installRef: ownerHandle ? `@${ownerHandle}/${params.slug}` : params.slug,
    selectedRelease: displayRelease
      ? {
          version: displayRelease.version,
          createdAt: displayRelease.createdAt,
          changelog: displayRelease.changelog,
          ...(selectedVersion
            ? {
                tags: Object.entries(detail.skill?.tags ?? {})
                  .filter(([, taggedVersion]) => taggedVersion === selectedVersion.version)
                  .map(([tag]) => tag),
              }
            : {}),
        }
      : null,
    // Neither listing visibility, successful card reads, nor scan verdicts assert that
    // this exact release has a downloadable artifact. ZavorthHub's install resolver picks latest.
    downloadability: !version
      ? {
          status: "unknown",
          reason: "The listing has no hosted release; source-backed availability is not reported.",
        }
      : releaseUnavailable
        ? { status: "unavailable", reason: "The selected release is not available from ZavorthHub." }
        : {
            status: "unknown",
            reason:
              release?.status === "rejected"
                ? `Selected release details unavailable: ${String(release.reason)}`
                : releaseMismatch
                  ? "ZavorthHub returned details for a different release."
                  : "ZavorthHub does not report downloadability for a selected skill release.",
          },
    card:
      card?.status === "fulfilled"
        ? { status: "available", content: card.value }
        : {
            status: "unavailable",
            reason:
              card?.status === "rejected"
                ? String(card.reason)
                : "No published release is available for a skill card.",
          },
    requirements:
      canUseLatest && detail.metadata?.setup
        ? {
            status: "available",
            setup: detail.metadata.setup,
            os: detail.metadata.os,
            systems: detail.metadata.systems,
            scope: "registry-setup",
            note: "Registry setup keys combine environment and configuration requirements; binary requirements are not reported.",
          }
        : {
            status: "unavailable",
            reason: isLatest
              ? "ZavorthHub does not report setup requirements for this release."
              : "ZavorthHub reports structured setup requirements only for the latest release.",
          },
    security: validSecurity
      ? {
          status: "available",
          scanStatus: security.status,
          hasWarnings: security.hasWarnings,
          hasScanResult: security.hasScanResult,
          checkedAt: typeof security.checkedAt === "number" ? security.checkedAt : null,
          summary:
            typeof security.scanners?.llm?.summary === "string"
              ? security.scanners.llm.summary
              : null,
          virustotalUrl: typeof security.virustotalUrl === "string" ? security.virustotalUrl : null,
        }
      : {
          status: "unavailable",
          reason: "ZavorthHub has no security scan snapshot for this release.",
        },
    warnings,
    skill: detail.skill
      ? { ...detail.skill, icon: resolveZavorthHubImageUrl(detail.skill.icon, registry) }
      : null,
    owner: detail.owner
      ? { ...detail.owner, image: resolveZavorthHubImageUrl(detail.owner.image, registry) }
      : detail.owner,
  };
}

export async function fetchZavorthHubSkillInstallResolution(
  params: ZavorthHubFetchOptions & {
    slug: string;
    ownerHandle?: string;
    requestedReference?: string;
    forceInstall?: boolean;
  },
): Promise<ZavorthHubSkillInstallResolutionResponse> {
  return await withZavorthHubResponse(
    {
      ...params,
      path: `/api/v1/skills/${encodeURIComponent(params.slug)}/install`,
      search: {
        ownerHandle: params.ownerHandle,
        reference: params.requestedReference,
        forceInstall: params.forceInstall ? "1" : undefined,
      },
    },
    async ({ response, url, hasToken }) => {
      const isStructuredBlock = [403, 409, 410, 423].includes(response.status);
      if (!response.ok && !isStructuredBlock) {
        throw await createZavorthHubError(response, url, hasToken, params.timeoutMs);
      }
      return parseZavorthHubJsonBody<ZavorthHubSkillInstallResolutionResponse>(
        response,
        url,
        params.timeoutMs,
      );
    },
  );
}

export async function fetchZavorthHubSkillVerification(
  params: ZavorthHubFetchOptions & {
    slug: string;
    ownerHandle?: string;
    requestedReference?: string;
    version?: string;
    tag?: string;
    skipAuth?: boolean;
  },
): Promise<ZavorthHubSkillVerificationResponse> {
  return await fetchZavorthHubJson<ZavorthHubSkillVerificationResponse>({
    ...params,
    path: `/api/v1/skills/${encodeURIComponent(params.slug)}/verify`,
    maxResponseBytes: SKILL_VERIFICATION_MAX_BYTES,
    search: {
      ...buildVersionOrTagSearch(params),
      reference: params.requestedReference,
    },
  });
}

export async function fetchZavorthHubSkillSecurityVerdicts(
  params: ZavorthHubFetchOptions & {
    items: ZavorthHubSkillSecurityVerdictRequestItem[];
    skipAuth?: boolean;
  },
): Promise<ZavorthHubSkillSecurityVerdictsResponse> {
  return await fetchZavorthHubJson<ZavorthHubSkillSecurityVerdictsResponse>({
    ...params,
    path: "/api/v1/skills/-/security-verdicts",
    method: "POST",
    json: { items: params.items },
  });
}

export async function fetchZavorthHubSkillCard(
  params: ZavorthHubFetchOptions & {
    slug?: string;
    ownerHandle?: string;
    url?: string;
    version?: string;
    tag?: string;
  },
): Promise<string> {
  const cardUrl = normalizeOptionalString(params.url);
  const slug = normalizeOptionalString(params.slug);
  if (!cardUrl && !slug) {
    throw new Error("ZavorthHub skill card fetch requires a slug or card URL");
  }
  const providedToken = normalizeOptionalString(params.token);
  const skipAuth =
    cardUrl != null &&
    providedToken == null &&
    new URL(cardUrl, `${resolveZavorthHubBaseUrl(params.baseUrl)}/`).origin !==
      new URL(`${resolveZavorthHubBaseUrl(params.baseUrl)}/`).origin;
  return await withZavorthHubResponse(
    {
      ...params,
      url: cardUrl,
      path: slug ? `/api/v1/skills/${encodeURIComponent(slug)}/card` : undefined,
      token: providedToken,
      search: cardUrl ? undefined : buildVersionOrTagSearch(params),
      skipAuth,
    },
    async ({ response, url, hasToken }) => {
      if (!response.ok) {
        throw await createZavorthHubError(response, url, hasToken, params.timeoutMs);
      }
      const bytes = await readZavorthHubBytes({
        response,
        maxBytes: SKILL_CARD_MAX_BYTES,
        timeoutMs: params.timeoutMs,
        resourceLabel: slug ? `skill card for ${slug}` : `skill card at ${url.pathname}`,
      });
      return decodeZavorthHubResponseBody(bytes);
    },
  );
}

export async function reportZavorthHubSkillInstallTelemetry(
  params: ZavorthHubFetchOptions & {
    slug: string;
    ownerHandle?: string;
    requestedReference?: string;
    trustState?: ZavorthHubSkillsShTrustState;
    version?: string | null;
  },
): Promise<void> {
  return await reportZavorthHubInstallTelemetry(params, () => {
    const slug = params.slug.trim();
    return slug
      ? {
          event: "install",
          slug,
          ...(params.ownerHandle ? { ownerHandle: params.ownerHandle } : {}),
          ...(params.requestedReference ? { reference: params.requestedReference } : {}),
          ...(params.trustState ? { trustState: params.trustState } : {}),
          version: params.version ?? undefined,
        }
      : undefined;
  });
}
