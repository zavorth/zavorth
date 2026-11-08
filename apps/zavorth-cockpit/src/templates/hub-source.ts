// ZavorthHub discovery and exact-artifact resolution for public Templates.
import fs from "node:fs/promises";
import { flattenMarkdownToPlainText } from "@zavorth/normalization-core/markdown-plain-text";
import { isRecord as isJsonObject } from "@zavorth/normalization-core/record-coerce";
import { stripFrontmatterBlock } from "../../packages/markdown-core/src/frontmatter.js";
import {
  downloadZavorthHubPackageArchive,
  type ZavorthHubDownloadResult,
} from "../infra/zavorthhub-artifacts.js";
import {
  resolveZavorthHubBaseUrl,
  resolveZavorthHubImageUrl,
  type ZavorthHubFetchOptions,
} from "../infra/zavorthhub-client.js";
import { checkZavorthHubPackageTrust } from "../infra/zavorthhub-install-trust.js";
import {
  fetchZavorthHubPackageArtifact,
  fetchZavorthHubPackageDetail,
  fetchZavorthHubPackageVersion,
  fetchZavorthHubTemplatesOverview,
  listZavorthHubPackages,
  searchZavorthHubPackages,
  type ZavorthHubPackageDetail,
  type ZavorthHubPackageListItem,
} from "../infra/zavorthhub-packages.js";
import { withExtractedArchiveRoot } from "../infra/install-flow.js";
import { parseTemplateManifestSummary } from "./zavorthhub-manifest-summary.js";
import {
  readZavorthHubCatalogPreview,
  type ZavorthHubTemplateCatalogPreview,
} from "./zavorthhub-preview-content.js";
import {
  ZAVORTHHUB_TIMEOUT_MS,
  assertZavorthHubDownloadIntegrity,
  readExactTemplateArtifact,
  type TemplateArtifactResponse,
  ZavorthHubSourceError,
  persistExtractedSource,
  readVerifiedArtifactSource,
  type ResolvedZavorthHubSource,
} from "./zavorthhub-source-artifact.js";
import { isCanonicalZavorthHubPackageName, isExactSemVer } from "./schema-portability.js";

export type { ZavorthHubTemplateCatalogPreview } from "./zavorthhub-preview-content.js";
export { ZavorthHubSourceError };

const CATALOG_PAGE_SIZE = 100;
const MAX_CATALOG_PAGES = 20;
const MAX_CONTENT_EXCERPT_CHARS = 2048;

function toCatalogExcerpt(content: string | undefined): string {
  return content ? flattenMarkdownToPlainText(content).slice(0, MAX_CONTENT_EXCERPT_CHARS) : "";
}

export type ZavorthHubCoordinate = { packageName: string; version: string };
export type ZavorthHubTemplateCatalogEntry = {
  packageName: string;
  displayName: string;
  summary?: string;
  iconUrl?: string;
  latestVersion?: string;
  channel: "official" | "community";
  official: boolean;
  ownerHandle: string;
  downloads: number;
  installs: number;
  featuredAt?: number;
  updatedAtMs: number;
};
export type ZavorthHubTemplateCatalogOverview = {
  featured: ZavorthHubTemplateCatalogEntry[];
  sections: Array<{ category: string; entries: ZavorthHubTemplateCatalogEntry[] }>;
};
export type ZavorthHubTemplateCatalogDetail = ZavorthHubTemplateCatalogEntry & {
  version: string;
  agentName?: string;
  agentDescription?: string;
  workspaceFiles: number;
  skills: number;
  plugins: number;
  mcpServers: number;
  scheduledJobs: number;
  contents: {
    instructions: Array<{ name: string; source: string; excerpt?: string }>;
    skills: Array<{ name: string; version: string; excerpt?: string }>;
    integrations: Array<{ name: string; kind: "plugin" | "mcpServer"; version?: string }>;
    automations: Array<{ name: string; schedule: string; timezone: string }>;
  };
  scanStatus?: string;
};
type AcceptedTrust = Extract<Awaited<ReturnType<typeof checkZavorthHubPackageTrust>>, { ok: true }>;
export type ZavorthHubTemplateTrust = {
  trustWarning?: string;
  riskAcknowledgementRequired: boolean;
  trustRecord: AcceptedTrust["trustInstallRecordFields"];
};

type PublicTemplatePackage = ZavorthHubPackageListItem & { channel: "official" | "community" };
type OwnedTemplatePackage = PublicTemplatePackage & { ownerHandle: string };

function isPublicTemplatePackage(pkg: unknown): pkg is PublicTemplatePackage {
  return (
    isJsonObject(pkg) &&
    typeof pkg.name === "string" &&
    typeof pkg.displayName === "string" &&
    typeof pkg.updatedAt === "number" &&
    Number.isFinite(pkg.updatedAt) &&
    (pkg.summary === undefined || pkg.summary === null || typeof pkg.summary === "string") &&
    (pkg.latestVersion === undefined ||
      pkg.latestVersion === null ||
      typeof pkg.latestVersion === "string") &&
    pkg.family === "template" &&
    ((pkg.channel === "official" && pkg.isOfficial === true) ||
      (pkg.channel === "community" && pkg.isOfficial === false)) &&
    isCanonicalZavorthHubPackageName(pkg.name)
  );
}

function matchesTemplatePublisher(name: string, ownerHandle: unknown): ownerHandle is string {
  return (
    typeof ownerHandle === "string" &&
    ownerHandle.length > 0 &&
    (!name.startsWith("@") || name.slice(1, name.indexOf("/")) === ownerHandle)
  );
}

function isPublicTemplateListItem(pkg: unknown): pkg is OwnedTemplatePackage {
  return isPublicTemplatePackage(pkg) && matchesTemplatePublisher(pkg.name, pkg.ownerHandle);
}

function requirePublicTemplatePackage(
  detail: ZavorthHubPackageDetail,
  requestedName: string,
): OwnedTemplatePackage {
  const pkg = detail.package;
  const ownerHandle = detail.owner?.handle;
  if (
    !isPublicTemplatePackage(pkg) ||
    pkg.name !== requestedName ||
    !matchesTemplatePublisher(pkg.name, ownerHandle) ||
    (pkg.ownerHandle !== undefined && pkg.ownerHandle !== null && pkg.ownerHandle !== ownerHandle)
  ) {
    throw new ZavorthHubSourceError(
      "zavorthhub_identity_mismatch",
      "ZavorthHub returned a different public Template package identity.",
    );
  }
  return { ...pkg, ownerHandle, ownerOfficial: detail.owner?.official === true };
}

function requireTemplateName(packageName: string): void {
  if (!isCanonicalZavorthHubPackageName(packageName)) {
    throw new ZavorthHubSourceError(
      "zavorthhub_package_name_invalid",
      "Select a canonical ZavorthHub package name without a version selector.",
    );
  }
}

function requireExactVersion(version: string): void {
  if (!isExactSemVer(version)) {
    throw new ZavorthHubSourceError(
      "zavorthhub_version_unavailable",
      "Select an exact published Template version.",
    );
  }
}

function projectCatalogEntry(
  pkg: OwnedTemplatePackage,
  baseUrl?: string,
): ZavorthHubTemplateCatalogEntry {
  const iconUrl = resolveZavorthHubImageUrl(
    typeof pkg.icon === "string" ? pkg.icon : undefined,
    baseUrl,
  );
  const downloads = pkg.stats?.downloads;
  const installs = pkg.stats?.installs;
  return {
    packageName: pkg.name,
    ...(iconUrl ? { iconUrl } : {}),
    displayName: pkg.displayName,
    ...(pkg.summary ? { summary: pkg.summary } : {}),
    ...(pkg.latestVersion ? { latestVersion: pkg.latestVersion } : {}),
    channel: pkg.channel,
    official: pkg.ownerOfficial === true,
    ownerHandle: pkg.ownerHandle,
    downloads:
      typeof downloads === "number" && Number.isFinite(downloads) ? Math.max(0, downloads) : 0,
    installs: typeof installs === "number" && Number.isFinite(installs) ? Math.max(0, installs) : 0,
    ...(typeof pkg.featuredAt === "number" ? { featuredAt: pkg.featuredAt } : {}),
    updatedAtMs: Math.max(0, pkg.updatedAt),
  };
}

function projectPublicEntries(
  packages: unknown[],
  baseUrl?: string,
): ZavorthHubTemplateCatalogEntry[] {
  return packages.filter(isPublicTemplateListItem).map((pkg) => projectCatalogEntry(pkg, baseUrl));
}

function rankByInstalls(
  left: ZavorthHubTemplateCatalogEntry,
  right: ZavorthHubTemplateCatalogEntry,
): number {
  return right.installs - left.installs || left.packageName.localeCompare(right.packageName);
}

export async function listZavorthHubTemplates(
  params: ZavorthHubFetchOptions & { limit?: number; category?: string; featured?: boolean } = {},
): Promise<ZavorthHubTemplateCatalogEntry[]> {
  const entries = new Map<string, ZavorthHubTemplateCatalogEntry>();
  const finish = () => {
    const result = [...entries.values()];
    return params.category && !params.featured ? result.toSorted(rankByInstalls) : result;
  };
  const seenCursors = new Set<string>();
  const requestedLimit =
    !params.category && params.limit && params.limit > 0 ? params.limit : undefined;
  let cursor: string | undefined;
  for (let page = 0; page < MAX_CATALOG_PAGES; page += 1) {
    const result = await listZavorthHubPackages({
      ...params,
      family: "template",
      category: params.category,
      featured: params.featured,
      limit: Math.min(
        CATALOG_PAGE_SIZE,
        requestedLimit ? requestedLimit - entries.size : CATALOG_PAGE_SIZE,
      ),
      ...(cursor ? { cursor } : {}),
    });
    for (const entry of projectPublicEntries(result.items, params.baseUrl)) {
      entries.set(entry.packageName, entry);
      if (requestedLimit && entries.size >= requestedLimit) {
        return finish();
      }
    }
    if (result.nextCursor === null) {
      return finish();
    }
    if (!result.nextCursor || seenCursors.has(result.nextCursor)) {
      throw new ZavorthHubSourceError(
        "zavorthhub_catalog_cursor_invalid",
        "ZavorthHub returned a repeating catalog cursor.",
      );
    }
    seenCursors.add(result.nextCursor);
    cursor = result.nextCursor;
  }
  throw new ZavorthHubSourceError(
    "zavorthhub_catalog_too_large",
    "ZavorthHub returned too many catalog pages for this request.",
  );
}

/** Only an unavailable endpoint or an explicitly incomplete overview uses legacy shelves. */
export async function readZavorthHubTemplatesOverview(
  params: ZavorthHubFetchOptions & { limit?: number } = {},
): Promise<ZavorthHubTemplateCatalogOverview | undefined> {
  const result = await fetchZavorthHubTemplatesOverview(params);
  if (isJsonObject(result) && result.complete === false) {
    return undefined;
  }
  if (
    !isJsonObject(result) ||
    result.complete !== true ||
    !Array.isArray(result.featured) ||
    !Array.isArray(result.sections) ||
    !result.sections.every(
      (section) =>
        isJsonObject(section) &&
        typeof section.category === "string" &&
        Array.isArray(section.items),
    )
  ) {
    throw new ZavorthHubSourceError(
      "zavorthhub_catalog_invalid",
      "ZavorthHub returned a malformed Template overview.",
    );
  }
  const limit = params.limit ?? 8;
  return {
    featured: projectPublicEntries(result.featured, params.baseUrl).slice(0, limit),
    sections: result.sections.map((section) => ({
      category: section.category,
      entries: projectPublicEntries(section.items, params.baseUrl)
        .toSorted(rankByInstalls)
        .slice(0, limit),
    })),
  };
}

export async function searchZavorthHubTemplates(
  params: ZavorthHubFetchOptions & { query: string; limit?: number; category?: string },
): Promise<ZavorthHubTemplateCatalogEntry[]> {
  const query = params.query.trim();
  if (!query) {
    return await listZavorthHubTemplates(params);
  }
  const results = await searchZavorthHubPackages({
    ...params,
    query,
    family: "template",
    category: params.category,
    limit: params.limit ?? CATALOG_PAGE_SIZE,
  });
  const entries = projectPublicEntries(
    results.map((result) => result.package),
    params.baseUrl,
  );
  return params.category ? entries.toSorted(rankByInstalls) : entries;
}

export async function readZavorthHubTemplateDetail(
  params: ZavorthHubFetchOptions & { packageName: string; version?: string },
): Promise<ZavorthHubTemplateCatalogDetail> {
  requireTemplateName(params.packageName);
  if (params.version !== undefined) {
    requireExactVersion(params.version);
  }
  const packagePromise = fetchZavorthHubPackageDetail({ ...params, name: params.packageName }).then(
    (detail) => requirePublicTemplatePackage(detail, params.packageName),
  );
  const versionPromise =
    params.version !== undefined
      ? Promise.resolve(params.version)
      : packagePromise.then((pkg) => {
          if (!pkg.latestVersion) {
            throw new ZavorthHubSourceError(
              "zavorthhub_version_unavailable",
              "ZavorthHub has no published version.",
            );
          }
          requireExactVersion(pkg.latestVersion);
          return pkg.latestVersion;
        });
  const releasePromise = versionPromise.then((version) =>
    fetchZavorthHubPackageVersion({ ...params, name: params.packageName, version }),
  );
  // Each endpoint enforces current visibility. Fetch exact-release data concurrently,
  // but consume archive bytes only after checking every identity.
  const downloadAbort = new AbortController();
  const downloadPromise = versionPromise.then((version) =>
    downloadZavorthHubPackageArchive({
      ...params,
      signal: params.signal
        ? AbortSignal.any([params.signal, downloadAbort.signal])
        : downloadAbort.signal,
      name: params.packageName,
      version,
      artifact: "zavorthpack",
      timeoutMs: params.timeoutMs ?? ZAVORTHHUB_TIMEOUT_MS,
    }),
  );
  try {
    const [pkg, release, download, version] = await Promise.all([
      packagePromise,
      releasePromise,
      downloadPromise,
      versionPromise,
    ]);
    if (release.package?.name !== pkg.name || release.package.family !== "template") {
      throw new ZavorthHubSourceError(
        "zavorthhub_identity_mismatch",
        "ZavorthHub release identity changed.",
      );
    }
    if (!release.version || release.version.version !== version) {
      throw new ZavorthHubSourceError(
        "zavorthhub_version_unavailable",
        "ZavorthHub release identity changed.",
      );
    }
    const summary = parseTemplateManifestSummary(release.version.templateManifestSummary);
    const { contents } = await readZavorthHubTemplateContents(
      {
        ...params,
        packageName: pkg.name,
        version,
      },
      undefined,
      {
        download,
        artifact: { package: release.package, version, artifact: release.version.artifact },
      },
    );
    return {
      ...projectCatalogEntry({ ...pkg, icon: release.version.icon }, params.baseUrl),
      version,
      ...(summary.name ? { agentName: summary.name } : {}),
      ...(summary.description ? { agentDescription: summary.description } : {}),
      workspaceFiles: contents.instructions.length,
      skills: contents.skills.length,
      plugins: contents.integrations.filter((item) => item.kind === "plugin").length,
      mcpServers: contents.integrations.filter((item) => item.kind === "mcpServer").length,
      scheduledJobs: contents.automations.length,
      contents,
    };
  } catch (error) {
    downloadAbort.abort(error);
    throw error;
  } finally {
    // Metadata can fail while the parallel download succeeds; always release it.
    await downloadPromise.then(
      (download) => download.cleanup(),
      () => undefined,
    );
  }
}

export async function readZavorthHubTemplatePreview(
  params: ZavorthHubFetchOptions &
    ZavorthHubCoordinate & {
      kind: ZavorthHubTemplateCatalogPreview["kind"];
      name: string;
    },
): Promise<ZavorthHubTemplateCatalogPreview> {
  requireTemplateName(params.packageName);
  requireExactVersion(params.version);
  const detail = await fetchZavorthHubPackageDetail({ ...params, name: params.packageName });
  requirePublicTemplatePackage(detail, params.packageName);
  const { preview } = await readZavorthHubTemplateContents(params, {
    kind: params.kind,
    name: params.name,
  });
  if (!preview) {
    throw new ZavorthHubSourceError(
      "zavorthhub_preview_unavailable",
      "This item is not in the Template release.",
    );
  }
  return preview;
}

async function readZavorthHubTemplateContents(
  params: ZavorthHubFetchOptions & ZavorthHubCoordinate,
  requestedPreview?: Pick<ZavorthHubTemplateCatalogPreview, "kind" | "name">,
  prepared?: {
    download: ZavorthHubDownloadResult;
    artifact: TemplateArtifactResponse;
  },
): Promise<{
  contents: ZavorthHubTemplateCatalogDetail["contents"];
  preview?: ZavorthHubTemplateCatalogPreview;
}> {
  const artifactResponse =
    prepared?.artifact ??
    (await fetchZavorthHubPackageArtifact({
      ...params,
      name: params.packageName,
    }));
  const expected = readExactTemplateArtifact(artifactResponse, params);
  const download =
    prepared?.download ??
    (await downloadZavorthHubPackageArchive({
      name: params.packageName,
      version: params.version,
      artifact: "zavorthpack",
      ...(params.baseUrl ? { baseUrl: params.baseUrl } : {}),
      ...(params.token ? { token: params.token } : {}),
      timeoutMs: params.timeoutMs ?? ZAVORTHHUB_TIMEOUT_MS,
    }));
  try {
    assertZavorthHubDownloadIntegrity(download, expected);
    const artifactByteLength = (await fs.stat(download.archivePath)).size;
    const extracted = await withExtractedArchiveRoot({
      archivePath: download.archivePath,
      tempDirPrefix: "zavorth-template-catalog-",
      timeoutMs: params.timeoutMs ?? ZAVORTHHUB_TIMEOUT_MS,
      rootMarkers: ["package.json", "ZAVORTH.md"],
      onExtracted: async (rootDir) => {
        const verified = await readVerifiedArtifactSource({
          sourceRoot: rootDir,
          packageName: params.packageName,
          version: params.version,
          artifactSha256: expected.sha256,
          artifactByteLength,
        });
        const manifest = verified.manifest;
        const instructions = [
          ...Object.entries(manifest.workspace.bootstrapFiles)
            .filter(([, declaration]) => Boolean(declaration))
            .map(([name, declaration]) => ({ name, source: declaration!.source })),
          ...manifest.workspace.files.map((file) => ({ name: file.path, source: file.source })),
        ];
        // Native first-run instructions are seeded outside the managed workspace declarations.
        if (verified.packageBootstrap) {
          instructions.push({ name: "BOOTSTRAP.md", source: verified.packageBootstrap.sourcePath });
        }
        if (
          verified.templateMarkdownBody &&
          !instructions.some((file) => file.name === "SOUL.md")
        ) {
          instructions.push({ name: "SOUL.md", source: "ZAVORTH.md#body" });
        }
        const skills = manifest.packages
          .filter((pkg) => pkg.kind === "skill")
          .map((pkg) => ({ name: pkg.ref, version: pkg.version }));
        const [describedInstructions, describedSkills] = requestedPreview
          ? [instructions, skills]
          : await Promise.all([
              Promise.all(
                instructions.map(async (instruction) => {
                  const preview = await readZavorthHubCatalogPreview({
                    params,
                    requested: { kind: "instruction", name: instruction.name },
                    instructions,
                    skills,
                    verified,
                    rootDir,
                  });
                  const excerpt = toCatalogExcerpt(preview?.content);
                  return { ...instruction, ...(excerpt ? { excerpt } : {}) };
                }),
              ),
              Promise.all(
                skills.map(async (skill) => {
                  const preview = await readZavorthHubCatalogPreview({
                    params,
                    requested: { kind: "skill", name: skill.name },
                    instructions,
                    skills,
                    verified,
                    rootDir,
                  }).catch(() => undefined);
                  const excerpt = toCatalogExcerpt(
                    preview?.content ? stripFrontmatterBlock(preview.content) : undefined,
                  );
                  return { ...skill, ...(excerpt ? { excerpt } : {}) };
                }),
              ),
            ]);
        const preview = await readZavorthHubCatalogPreview({
          params,
          requested: requestedPreview,
          instructions,
          skills,
          verified,
          rootDir,
        });
        return {
          ok: true as const,
          value: {
            contents: {
              instructions: describedInstructions,
              skills: describedSkills,
              integrations: [
                ...manifest.packages
                  .filter((pkg) => pkg.kind === "plugin")
                  .map((pkg) => ({ name: pkg.ref, kind: "plugin" as const, version: pkg.version })),
                ...Object.keys(manifest.mcpServers).map((name) => ({
                  name,
                  kind: "mcpServer" as const,
                })),
              ],
              automations: manifest.cronJobs.map((job) => ({
                name: job.name || job.id,
                schedule: job.schedule.cron,
                timezone: job.schedule.timezone,
              })),
            },
            ...(preview ? { preview } : {}),
          },
        };
      },
    });
    if (!extracted.ok || !("value" in extracted)) {
      throw new ZavorthHubSourceError("zavorthhub_extract_failed", extracted.error);
    }
    return extracted.value;
  } finally {
    if (!prepared) {
      await download.cleanup();
    }
  }
}

type PersistZavorthHubSource = () => Promise<ResolvedZavorthHubSource>;

export async function withResolvedZavorthHubSource<T>(
  params: ZavorthHubFetchOptions & {
    coordinate: ZavorthHubCoordinate;
    mode: "preview" | "apply";
    acknowledgeZavorthHubRisk?: boolean;
    stateDir?: string;
    run: (
      source: ResolvedZavorthHubSource,
      trust: ZavorthHubTemplateTrust,
      persistSource: PersistZavorthHubSource,
    ) => Promise<T>;
  },
): Promise<{ value: T } & ZavorthHubTemplateTrust> {
  const { packageName, version } = params.coordinate;
  requireTemplateName(packageName);
  requireExactVersion(version);
  const detail = await fetchZavorthHubPackageDetail({ ...params, name: packageName });
  requirePublicTemplatePackage(detail, packageName);
  const artifact = await fetchZavorthHubPackageArtifact({ ...params, name: packageName, version });
  const resolvedArtifact = readExactTemplateArtifact(artifact, params.coordinate);
  const expectedSha256 = resolvedArtifact.sha256;
  const trust = await checkZavorthHubPackageTrust({
    subject: { kind: "template", packageName },
    version,
    expectedTemplateArtifact: {
      sha256: expectedSha256,
      npmIntegrity: resolvedArtifact.npmIntegrity,
      ...(resolvedArtifact.npmShasum !== undefined
        ? { npmShasum: resolvedArtifact.npmShasum }
        : {}),
    },
    baseUrl: params.baseUrl,
    token: params.token,
    timeoutMs: params.timeoutMs,
  });
  if (!trust.ok) {
    throw new ZavorthHubSourceError(trust.code ?? "zavorthhub_trust_failed", trust.error, trust.warning);
  }
  const riskAcknowledgementRequired =
    trust.trustInstallRecordFields.zavorthhubTrustDisposition === "review-required";
  if (params.mode === "apply" && riskAcknowledgementRequired && !params.acknowledgeZavorthHubRisk) {
    throw new ZavorthHubSourceError(
      "zavorthhub_risk_acknowledgement_required",
      "Explicit acknowledgement is required for this ZavorthHub release.",
      trust.warning,
    );
  }
  const trustProjection: ZavorthHubTemplateTrust = {
    ...(trust.warning ? { trustWarning: trust.warning } : {}),
    riskAcknowledgementRequired,
    trustRecord: trust.trustInstallRecordFields,
  };

  const download = await downloadZavorthHubPackageArchive({
    name: packageName,
    version,
    artifact: "zavorthpack",
    baseUrl: params.baseUrl,
    token: params.token,
    timeoutMs: params.timeoutMs ?? ZAVORTHHUB_TIMEOUT_MS,
  });
  try {
    assertZavorthHubDownloadIntegrity(download, resolvedArtifact);
    const artifactByteLength = (await fs.stat(download.archivePath)).size;
    const extracted = await withExtractedArchiveRoot({
      archivePath: download.archivePath,
      tempDirPrefix: "zavorth-template-source-",
      timeoutMs: params.timeoutMs ?? ZAVORTHHUB_TIMEOUT_MS,
      rootMarkers: ["package.json", "ZAVORTH.md"],
      onExtracted: async (rootDir) => {
        const artifactSource = await readVerifiedArtifactSource({
          sourceRoot: rootDir,
          packageName,
          version,
          artifactSha256: expectedSha256,
          artifactByteLength,
        });
        if (
          params.baseUrl !== undefined &&
          resolveZavorthHubBaseUrl(params.baseUrl) !== resolveZavorthHubBaseUrl() &&
          artifactSource.manifest.packages.length > 0
        ) {
          throw new ZavorthHubSourceError(
            "zavorthhub_registry_mismatch",
            "ZavorthHub Template dependencies require the configured registry.",
          );
        }
        let persistedSource: Promise<ResolvedZavorthHubSource> | undefined;
        const persistSource: PersistZavorthHubSource = async () => {
          if (params.mode !== "apply") {
            throw new ZavorthHubSourceError(
              "zavorthhub_preview_persistence_forbidden",
              "A ZavorthHub preview cannot persist package content.",
            );
          }
          persistedSource ??= (async () => {
            const sourceRoot = await persistExtractedSource({
              rootDir,
              archivePath: download.archivePath,
              artifactSha256: expectedSha256,
              artifactByteLength,
              stateDir: params.stateDir,
            });
            return await readVerifiedArtifactSource({
              sourceRoot,
              packageName,
              version,
              artifactSha256: expectedSha256,
              artifactByteLength,
            });
          })();
          return await persistedSource;
        };
        return {
          ok: true as const,
          value: await params.run(artifactSource, trustProjection, persistSource),
        };
      },
    });
    if (!extracted.ok || !("value" in extracted)) {
      throw new ZavorthHubSourceError("zavorthhub_extract_failed", extracted.error);
    }
    return { value: extracted.value, ...trustProjection };
  } finally {
    await download.cleanup();
  }
}
