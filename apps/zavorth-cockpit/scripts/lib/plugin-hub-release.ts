import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { truncateUtf16Safe } from "../../packages/normalization-core/src/utf16-slice.js";
import { retryZavorthHubRead } from "../../src/infra/zavorthhub-retry.js";
import { runTasksWithConcurrency } from "../../src/utils/run-with-concurrency.js";
import { readBoundedResponseText } from "./bounded-response.mjs";
import { resolveZavorthZavorthHubPackageFamily } from "./zavorthhub-package-family.mjs";
import {
  classifyZavorthHubPublication,
  type ZavorthHubPublicationState,
} from "./zavorthhub-publication-state.mjs";
import {
  assertPluginReleaseDependencyFreshness,
  collectChangedPathsFromGitRange,
  collectChangedExtensionIdsFromPaths,
  assertPluginReleaseVersionFloors,
  parsePluginReleaseArgs,
  resolveGitCommitSha,
  resolveChangedPublishablePluginPackages,
  resolveSelectedPublishablePluginPackages,
  type GitRangeSelection,
  type NpmLatestVersionResolver,
  type PluginReleaseSelectionMode,
} from "./plugin-npm-release.ts";
import {
  collectExtensionPackageJsonCandidates,
  hasPluginPublicationSharedAuthorityChanges,
  PLUGIN_PUBLICATION_SHARED_AUTHORITY_PATHS,
} from "./plugin-publication-candidates.ts";
import {
  collectPublishablePluginPackagesFromCandidates,
  type PluginPackageJson,
  type PublishablePluginPackage,
} from "./plugin-publication-collector.ts";

export {
  assertPluginReleaseDependencyFreshness,
  assertPluginReleaseVersionFloors,
  parsePluginReleaseArgs,
};
export type { PublishablePluginPackage } from "./plugin-publication-collector.ts";

type PluginReleasePlanItem = PublishablePluginPackage & {
  publication: ZavorthHubPublicationState;
  alreadyPublished: boolean;
  artifactName: string;
  family: "" | "code-plugin";
};

type PluginReleasePlan = {
  all: PluginReleasePlanItem[];
  warnings: string[];
  candidates: PluginReleasePlanItem[];
  bootstrapCandidates: PluginReleasePlanItem[];
  missingTrustedPublisher: PluginReleasePlanItem[];
  skippedPublished: PluginReleasePlanItem[];
  pendingPublication: PluginReleasePlanItem[];
  failedPublication: PluginReleasePlanItem[];
};

export type ZavorthHubPackageObservation = {
  publication: ZavorthHubPublicationState;
  packageExists: boolean;
  alreadyPublished: boolean;
  hasTrustedPublisher: boolean;
  trustedPublisher: {
    provider: string | null;
    repository: string | null;
    workflowFilename: string | null;
    environment: string | null;
  } | null;
};

type PluginReleasePlanItemWithPackageState = PluginReleasePlanItem & {
  packageExists: boolean;
  hasTrustedPublisher: boolean;
};

type ZavorthHubPublishablePluginPackageFilters = {
  extensionIds?: readonly string[];
  packageNames?: readonly string[];
};

const ZAVORTHHUB_DEFAULT_REGISTRY = "https://zavorthhub.ai";
const ZAVORTHHUB_REQUEST_TIMEOUT_MS = 30_000;
const ZAVORTHHUB_RESPONSE_BODY_MAX_BYTES = 64 * 1024;
const ZAVORTHHUB_ERROR_BODY_MAX_BYTES = 8 * 1024;
const ZAVORTHHUB_ERROR_BODY_MAX_CHARS = 400;
// All-publishable releases query dozens of packages. Bound registry pressure while
// allowing independent package state reads to leave the core publish critical path quickly.
const ZAVORTHHUB_RELEASE_PLAN_CONCURRENCY = 8;
const ZAVORTH_PLUGIN_ZAVORTHHUB_REPOSITORY = "zavorth/zavorth";
const ZAVORTH_PLUGIN_ZAVORTHHUB_WORKFLOW_FILENAME = "plugin-zavorthhub-release.yml";
const ZAVORTHHUB_RELEASE_AUTHORITY_PATHS = [
  ".github/workflows/plugin-zavorthhub-release.yml",
  ".github/actions/setup-node-env",
  "scripts/lib/bounded-command.mjs",
  "scripts/lib/bounded-command.mts",
  "scripts/lib/managed-child-process.mts",
  "scripts/lib/vitest-resource-ownership.mts",
  "scripts/lib/tsx-cli-shim.mjs",
  "scripts/lib/bounded-response.mjs",
  "scripts/lib/plugin-npm-release.ts",
  "scripts/lib/plugin-zavorthhub-release.ts",
  "scripts/lib/zavorthhub-package-family.mjs",
  "scripts/lib/zavorthhub-publication-state.mjs",
  "scripts/plugin-zavorthhub-recovery.mjs",
  "scripts/zavorth-npm-release-check.ts",
  "scripts/zavorthhub-prepared-artifact.mjs",
  "scripts/plugin-zavorthhub-publish.sh",
  "scripts/plugin-zavorthhub-release-check.ts",
  "scripts/plugin-zavorthhub-release-plan.ts",
] as const;

function getRegistryBaseUrl(explicit?: string) {
  return (
    explicit?.trim() ||
    process.env.ZAVORTHHUB_REGISTRY?.trim() ||
    process.env.ZAVORTHHUB_SITE?.trim() ||
    ZAVORTHHUB_DEFAULT_REGISTRY
  );
}

type ZavorthHubRequestOptions = {
  fetchImpl?: typeof fetch;
  requestTimeoutMs?: number;
};

type ZavorthHubRetryOptions = ZavorthHubRequestOptions & {
  sleep?: (ms: number) => Promise<void>;
};

async function fetchZavorthHubRequest(
  url: URL,
  options: ZavorthHubRequestOptions = {},
): Promise<{
  clearTimeout: () => void;
  response: Response;
  signal: AbortSignal;
  timeoutPromise: Promise<never>;
}> {
  const timeoutMs = options.requestTimeoutMs ?? ZAVORTHHUB_REQUEST_TIMEOUT_MS;
  const controller = new AbortController();
  const timeoutError = Object.assign(
    new Error(`ZavorthHub request timed out after ${timeoutMs}ms: ${url.href}`),
    { code: "ETIMEDOUT" },
  );
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      controller.abort(timeoutError);
      reject(timeoutError);
    }, timeoutMs);
    timeout.unref?.();
  });

  try {
    const response = await Promise.race([
      (options.fetchImpl ?? fetch)(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
        signal: controller.signal,
      }),
      timeoutPromise,
    ]);
    return {
      clearTimeout: () => clearTimeout(timeout),
      response,
      signal: controller.signal,
      timeoutPromise,
    };
  } catch (error) {
    clearTimeout(timeout);
    throw error;
  }
}

async function cancelZavorthHubResponseBody(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

async function fetchZavorthHubRead(
  url: URL,
  options: ZavorthHubRetryOptions = {},
): Promise<Awaited<ReturnType<typeof fetchZavorthHubRequest>>> {
  return await retryZavorthHubRead(
    () =>
      fetchZavorthHubRequest(url, {
        fetchImpl: options.fetchImpl,
        requestTimeoutMs: options.requestTimeoutMs,
      }),
    {
      disposeRetry: async (request) => {
        await cancelZavorthHubResponseBody(request.response);
        request.clearTimeout();
      },
      retryRateLimit: true,
      sleep: options.sleep,
    },
  );
}

async function buildZavorthHubQueryError(
  message: string,
  request: Awaited<ReturnType<typeof fetchZavorthHubRequest>>,
): Promise<Error> {
  const { response } = request;
  let body: string;
  try {
    body = (
      await readBoundedResponseText(response, message, ZAVORTHHUB_ERROR_BODY_MAX_BYTES, {
        signal: request.signal,
        timeoutPromise: request.timeoutPromise,
      })
    )
      .replace(/\s+/gu, " ")
      .trim();
  } catch {
    body = "";
  }
  if (body.length > ZAVORTHHUB_ERROR_BODY_MAX_CHARS) {
    body = `${truncateUtf16Safe(body, ZAVORTHHUB_ERROR_BODY_MAX_CHARS)}...`;
  }
  const diagnosticHeaders = ["retry-after", "x-request-id", "x-vercel-id", "cf-ray"]
    .map((name) => {
      const value = response.headers.get(name)?.trim();
      return value ? `${name}=${value}` : undefined;
    })
    .filter((value): value is string => Boolean(value));
  const detail = [
    body || response.statusText || `HTTP ${response.status}`,
    diagnosticHeaders.length > 0 ? `[${diagnosticHeaders.join("; ")}]` : undefined,
  ]
    .filter((value): value is string => Boolean(value))
    .join(" ");
  return new Error(`${message}: HTTP ${response.status} ${detail}`);
}

function formatZavorthHubPackageArtifactName(
  plugin: Pick<PublishablePluginPackage, "packageName" | "version">,
) {
  const safeName = plugin.packageName
    .replace(/^@/u, "")
    .replace(/[^A-Za-z0-9_.-]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
  return `zavorthhub-package-${safeName}-${plugin.version}`;
}

export function collectZavorthHubPublishablePluginPackages(
  rootDir = resolve("."),
  filters: ZavorthHubPublishablePluginPackageFilters = {},
): PublishablePluginPackage[] {
  return collectPublishablePluginPackagesFromCandidates(
    collectExtensionPackageJsonCandidates(rootDir),
    "zavorthhub",
    filters,
  );
}

export function collectPluginZavorthHubReleasePathsFromGitRange(params: {
  rootDir?: string;
  gitRange: GitRangeSelection;
}): string[] {
  return collectChangedPathsFromGitRange({ ...params, pathspecs: ["extensions"] });
}

function collectPluginZavorthHubRelevantPathsFromGitRange(params: {
  rootDir?: string;
  gitRange: GitRangeSelection;
}): string[] {
  return collectChangedPathsFromGitRange({
    ...params,
    pathspecs: [
      "extensions",
      ...PLUGIN_PUBLICATION_SHARED_AUTHORITY_PATHS,
      ...ZAVORTHHUB_RELEASE_AUTHORITY_PATHS,
    ],
  });
}

function hasSharedZavorthHubReleaseInputChanges(changedPaths: readonly string[]) {
  return (
    hasPluginPublicationSharedAuthorityChanges(changedPaths) ||
    changedPaths.some((path) =>
      ZAVORTHHUB_RELEASE_AUTHORITY_PATHS.some(
        (authorityPath) => path === authorityPath || path.startsWith(`${authorityPath}/`),
      ),
    )
  );
}

function resolveChangedZavorthHubPublishablePluginPackages(params: {
  plugins: PublishablePluginPackage[];
  changedPaths: readonly string[];
}): PublishablePluginPackage[] {
  return resolveChangedPublishablePluginPackages({
    plugins: params.plugins,
    changedExtensionIds: collectChangedExtensionIdsFromPaths(params.changedPaths),
  });
}

export function resolveSelectedZavorthHubPublishablePluginPackages(params: {
  plugins: PublishablePluginPackage[];
  selection?: string[];
  selectionMode?: PluginReleaseSelectionMode;
  gitRange?: GitRangeSelection;
  rootDir?: string;
}): PublishablePluginPackage[] {
  if (params.selectionMode === "all-publishable") {
    return params.plugins;
  }
  if (params.selection && params.selection.length > 0) {
    return resolveSelectedPublishablePluginPackages({
      plugins: params.plugins,
      selection: params.selection,
    });
  }
  if (params.gitRange) {
    const changedPaths = collectPluginZavorthHubRelevantPathsFromGitRange({
      rootDir: params.rootDir,
      gitRange: params.gitRange,
    });
    if (hasSharedZavorthHubReleaseInputChanges(changedPaths)) {
      return params.plugins;
    }
    return resolveChangedZavorthHubPublishablePluginPackages({
      plugins: params.plugins,
      changedPaths,
    });
  }
  return params.plugins;
}

function readPackageManifestAtGitRef(params: {
  rootDir?: string;
  ref: string;
  packageDir: string;
}): PluginPackageJson | null {
  const rootDir = params.rootDir ?? resolve(".");
  const commitSha = resolveGitCommitSha(rootDir, params.ref, "ref");
  try {
    const raw = execFileSync("git", ["show", `${commitSha}:${params.packageDir}/package.json`], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return JSON.parse(raw) as PluginPackageJson;
  } catch {
    return null;
  }
}

export function collectZavorthHubVersionGateErrors(params: {
  plugins: PublishablePluginPackage[];
  gitRange: GitRangeSelection;
  rootDir?: string;
}): string[] {
  const changedPaths = collectPluginZavorthHubReleasePathsFromGitRange({
    rootDir: params.rootDir,
    gitRange: params.gitRange,
  });
  const changedPlugins = resolveChangedZavorthHubPublishablePluginPackages({
    plugins: params.plugins,
    changedPaths,
  });

  const errors: string[] = [];
  for (const plugin of changedPlugins) {
    const baseManifest = readPackageManifestAtGitRef({
      rootDir: params.rootDir,
      ref: params.gitRange.baseRef,
      packageDir: plugin.packageDir,
    });
    if (baseManifest?.zavorth?.release?.publishToZavorthHub !== true) {
      continue;
    }
    const baseVersion =
      typeof baseManifest.version === "string" && baseManifest.version.trim()
        ? baseManifest.version.trim()
        : null;
    if (baseVersion === null || baseVersion !== plugin.version) {
      continue;
    }
    errors.push(
      `${plugin.packageName}@${plugin.version}: changed publishable plugin still has the same version in package.json.`,
    );
  }

  return errors;
}

async function readZavorthHubPublication(
  packageName: string,
  version: string,
  options: ZavorthHubRetryOptions & { registryBaseUrl?: string } = {},
): Promise<ZavorthHubPublicationState> {
  const resource = `/api/v1/packages/${encodeURIComponent(packageName)}/versions/${encodeURIComponent(version)}`;
  const message = `Failed to query ZavorthHub for ${packageName}@${version}`;
  const body = await readZavorthHubJson(`${resource}/publication`, message, options, true);
  const publication =
    body === undefined ? null : classifyZavorthHubPublication(body, { name: packageName, version });
  if (publication) {
    return publication;
  }
  return {
    state: (await zavorthHubResourceExists(resource, message, options)) ? "published" : "absent",
  };
}

async function zavorthHubResourceExists(
  resource: string,
  errorMessage: string,
  options: ZavorthHubRetryOptions & { registryBaseUrl?: string },
): Promise<boolean> {
  const url = new URL(resource, getRegistryBaseUrl(options.registryBaseUrl));
  const request = await fetchZavorthHubRead(url, options);
  const { response } = request;

  try {
    if (response.status === 404) {
      return false;
    }
    if (!response.ok) {
      throw await buildZavorthHubQueryError(errorMessage, request);
    }

    return true;
  } finally {
    await cancelZavorthHubResponseBody(response);
    request.clearTimeout();
  }
}

async function readZavorthHubJson(
  resource: string,
  message: string,
  options: ZavorthHubRetryOptions & { registryBaseUrl?: string },
  allowMissing = false,
): Promise<unknown> {
  const request = await fetchZavorthHubRead(
    new URL(resource, getRegistryBaseUrl(options.registryBaseUrl)),
    options,
  );
  try {
    if (allowMissing && request.response.status === 404) {
      return undefined;
    }
    if (!request.response.ok) {
      throw await buildZavorthHubQueryError(message, request);
    }
    return JSON.parse(
      await readBoundedResponseText(request.response, message, ZAVORTHHUB_RESPONSE_BODY_MAX_BYTES, {
        signal: request.signal,
        timeoutPromise: request.timeoutPromise,
      }),
    );
  } finally {
    await cancelZavorthHubResponseBody(request.response);
    request.clearTimeout();
  }
}

export async function observeZavorthHubPackage(
  packageName: string,
  version: string,
  options: ZavorthHubRetryOptions & { registryBaseUrl?: string } = {},
): Promise<ZavorthHubPackageObservation> {
  const resource = `/api/v1/packages/${encodeURIComponent(packageName)}`;
  const packageExists = await zavorthHubResourceExists(
    resource,
    `Failed to query ZavorthHub package ${packageName}`,
    options,
  );
  if (!packageExists) {
    // Public package metadata hides shells containing only staged releases.
    const publication = await readZavorthHubPublication(packageName, version, options);
    return {
      packageExists: publication.state !== "absent",
      publication,
      alreadyPublished: publication.state === "published",
      hasTrustedPublisher: false,
      trustedPublisher: null,
    };
  }
  const detail = await readZavorthHubJson(
    `${resource}/trusted-publisher`,
    `Failed to query ZavorthHub trusted publisher for ${packageName}`,
    options,
  );
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) {
    throw new Error(`${packageName}: invalid ZavorthHub trusted-publisher response.`);
  }
  const raw = Reflect.get(detail, "trustedPublisher");
  let trustedPublisher: ZavorthHubPackageObservation["trustedPublisher"] = null;
  if (raw != null) {
    if (typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error(`${packageName}: invalid ZavorthHub trusted-publisher observation.`);
    }
    const field = (key: string): string | null => {
      const value = Reflect.get(raw, key);
      if (value == null) {
        return null;
      }
      if (typeof value !== "string" || value.length > 256) {
        throw new Error(`${packageName}: invalid ZavorthHub trusted-publisher ${key}.`);
      }
      for (const character of value) {
        const code = character.charCodeAt(0);
        if (code < 32 || code === 127) {
          throw new Error(`${packageName}: invalid ZavorthHub trusted-publisher ${key}.`);
        }
      }
      return value;
    };
    trustedPublisher = {
      provider: field("provider"),
      repository: field("repository"),
      workflowFilename: field("workflowFilename"),
      environment: field("environment"),
    };
  }
  const publication = await readZavorthHubPublication(packageName, version, options);
  return {
    packageExists,
    publication,
    alreadyPublished: publication.state === "published",
    hasTrustedPublisher:
      trustedPublisher !== null &&
      trustedPublisher.repository === ZAVORTH_PLUGIN_ZAVORTHHUB_REPOSITORY &&
      trustedPublisher.workflowFilename === ZAVORTH_PLUGIN_ZAVORTHHUB_WORKFLOW_FILENAME &&
      trustedPublisher.environment === null,
    trustedPublisher,
  };
}

function stripPackageReleaseState(
  item: PluginReleasePlanItemWithPackageState,
): PluginReleasePlanItem {
  const {
    packageExists: _packageExists,
    hasTrustedPublisher: _hasTrustedPublisher,
    ...planItem
  } = item;
  return planItem;
}

export async function collectPluginZavorthHubReleasePlan(params?: {
  rootDir?: string;
  selection?: string[];
  selectionMode?: PluginReleaseSelectionMode;
  gitRange?: GitRangeSelection;
  registryBaseUrl?: string;
  fetchImpl?: typeof fetch;
  requestTimeoutMs?: number;
  resolveLatestVersion?: NpmLatestVersionResolver;
  sleep?: (ms: number) => Promise<void>;
  resolvePackageState?: (
    packageName: string,
    version: string,
  ) => Promise<
    Omit<ZavorthHubPackageObservation, "publication"> & { publication?: ZavorthHubPublicationState }
  >;
}): Promise<PluginReleasePlan> {
  const rootDir = params?.rootDir;
  const selection = params?.selection ?? [];
  const changedPaths = params?.gitRange
    ? collectPluginZavorthHubRelevantPathsFromGitRange({
        rootDir,
        gitRange: params.gitRange,
      })
    : [];
  const sharedInputChanged = hasSharedZavorthHubReleaseInputChanges(changedPaths);
  const extensionIds =
    params?.selectionMode === "all-publishable" || !params?.gitRange || sharedInputChanged
      ? undefined
      : collectChangedExtensionIdsFromPaths(changedPaths);
  const allPublishable = collectZavorthHubPublishablePluginPackages(rootDir, {
    extensionIds,
    packageNames: selection.length > 0 ? selection : undefined,
  });
  const selectedPublishable = resolveSelectedZavorthHubPublishablePluginPackages({
    plugins: allPublishable,
    selection,
    selectionMode: params?.selectionMode,
    gitRange: params?.gitRange,
    rootDir,
  });

  const explicitPublishSelection = params?.selectionMode !== undefined || selection.length > 0;
  if (explicitPublishSelection) {
    assertPluginReleaseVersionFloors(selectedPublishable, "Plugin ZavorthHub release plan");
  }
  const warnings = assertPluginReleaseDependencyFreshness(
    selectedPublishable,
    "Plugin ZavorthHub release plan",
    params?.resolveLatestVersion,
  );

  const planTasks = selectedPublishable.map((plugin) => async () => {
    const queryOptions = {
      registryBaseUrl: params?.registryBaseUrl,
      fetchImpl: params?.fetchImpl,
      requestTimeoutMs: params?.requestTimeoutMs,
      sleep: params?.sleep,
    };
    const observation = await (
      params?.resolvePackageState ??
      ((name, version) => observeZavorthHubPackage(name, version, queryOptions))
    )(plugin.packageName, plugin.version);
    // Existing digest-bound full-release receipts predate publication detail.
    const publication: ZavorthHubPublicationState = observation.publication ?? {
      state: observation.alreadyPublished ? "published" : "absent",
    };
    const { packageExists, hasTrustedPublisher } = observation;

    return {
      extensionId: plugin.extensionId,
      packageDir: plugin.packageDir,
      packageName: plugin.packageName,
      version: plugin.version,
      channel: plugin.channel,
      publishTag: plugin.publishTag,
      packageExists,
      hasTrustedPublisher,
      alreadyPublished: publication.state === "published",
      publication,
      artifactName: formatZavorthHubPackageArtifactName(plugin),
      family: resolveZavorthZavorthHubPackageFamily(plugin.packageName),
    } satisfies PluginReleasePlanItemWithPackageState;
  });
  const planResult = await runTasksWithConcurrency({
    tasks: planTasks,
    limit: ZAVORTHHUB_RELEASE_PLAN_CONCURRENCY,
    errorMode: "stop",
  });
  if (planResult.hasError) {
    throw planResult.firstError;
  }
  const planned = planResult.results;
  const all = planned.map(stripPackageReleaseState);

  return {
    all,
    warnings,
    candidates: planned
      .filter(
        (plugin) =>
          plugin.packageExists &&
          plugin.hasTrustedPublisher &&
          plugin.publication.state === "absent",
      )
      .map(stripPackageReleaseState),
    bootstrapCandidates: planned
      .filter((plugin) => !plugin.packageExists)
      .map(stripPackageReleaseState),
    missingTrustedPublisher: planned
      .filter(
        (plugin) =>
          plugin.packageExists &&
          !plugin.hasTrustedPublisher &&
          (plugin.publication.state === "absent" || plugin.publication.state === "published"),
      )
      .map(stripPackageReleaseState),
    // Same-run attempts finalize when their parent succeeds. Other-run attempts
    // refuse republish and fail if their parent fails; wait/skip is the only action.
    pendingPublication: planned
      .filter((plugin) => plugin.publication.state === "pending")
      .map(stripPackageReleaseState),
    failedPublication: planned
      .filter((plugin) => plugin.publication.state === "failed")
      .map(stripPackageReleaseState),
    skippedPublished: planned
      .filter((plugin) => plugin.alreadyPublished)
      .map(stripPackageReleaseState),
  };
}
