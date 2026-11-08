// Shared ZavorthHub URL, authentication, and bounded HTTP client.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  parseStrictNonNegativeInteger,
  resolveTimerTimeoutMs,
} from "@zavorth/normalization-core/number-coercion";
import { isStringArray } from "@zavorth/normalization-core/record-coerce";
import { normalizeOptionalString } from "@zavorth/normalization-core/string-coerce";
import { sleepWithAbort } from "./backoff.js";
import { retryZavorthHubRead } from "./zavorthhub-retry.js";
import { isTruthyEnvValue } from "./env.js";
import { isErrno } from "./errno.js";
import {
  cancelUnreadResponseBody,
  readResponseTextSnippet,
  readResponseWithLimit,
} from "./http-body.js";
import { fetchWithSsrFGuard, withTrustedEnvProxyGuardedFetchMode } from "./net/fetch-guard.js";
import { ssrfPolicyFromHttpBaseUrlAllowedOrigin } from "./net/ssrf.js";

const DEFAULT_ZAVORTHHUB_URL = "https://zavorthhub.ai";
const DEFAULT_FETCH_TIMEOUT_MS = 30_000;
const ZAVORTHHUB_ARCHIVE_MAX_BYTES = 256 * 1024 * 1024;
const ZAVORTHHUB_JSON_MAX_BYTES = 16 * 1024 * 1024;
const ZAVORTHHUB_ERROR_BODY_MAX_BYTES = 8 * 1024;
const ZAVORTHHUB_ERROR_BODY_MAX_CHARS = 400;

export type ZavorthHubFetchOptions = {
  baseUrl?: string;
  token?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
};

export type ZavorthHubRequestParams = ZavorthHubFetchOptions & {
  path?: string;
  url?: string;
  method?: "GET" | "POST";
  json?: unknown;
  form?: FormData;
  search?: Record<string, string | undefined>;
  skipAuth?: boolean;
  retryTransientReads?: boolean;
  headers?: Record<string, string>;
};

type ZavorthHubConfigLike = {
  token?: unknown;
  accessToken?: unknown;
  authToken?: unknown;
  apiToken?: unknown;
  auth?: ZavorthHubConfigLike | null;
  session?: ZavorthHubConfigLike | null;
  credentials?: ZavorthHubConfigLike | null;
  user?: ZavorthHubConfigLike | null;
};

function resolveZavorthHubRequestTimeoutMs(timeoutMs: unknown): number {
  return resolveTimerTimeoutMs(timeoutMs, DEFAULT_FETCH_TIMEOUT_MS);
}

export class ZavorthHubRequestError extends Error {
  readonly status: number;
  readonly requestPath: string;
  readonly responseBody: string;

  constructor(params: { path: string; status: number; body: string }) {
    super(`ZavorthHub ${params.path} failed (${params.status}): ${params.body}`);
    this.name = "ZavorthHubRequestError";
    this.status = params.status;
    this.requestPath = params.path;
    this.responseBody = params.body;
  }
}

/** Resolves the configured ZavorthHub base URL, falling back to the default public host. */
export function resolveZavorthHubBaseUrl(
  baseUrl?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const envValue =
    normalizeOptionalString(env.ZAVORTH_ZAVORTHHUB_URL) ||
    normalizeOptionalString(env.ZAVORTHHUB_URL) ||
    DEFAULT_ZAVORTHHUB_URL;
  const value = (normalizeOptionalString(baseUrl) || envValue).replace(/\/+$/, "");
  return value || DEFAULT_ZAVORTHHUB_URL;
}

export function resolveZavorthHubImageUrl(value: string | null | undefined, baseUrl?: string) {
  const normalized = normalizeOptionalString(value);
  if (!normalized) {
    return undefined;
  }
  try {
    const registryUrl = new URL(`${resolveZavorthHubBaseUrl(baseUrl)}/`);
    const url = new URL(normalized, registryUrl);
    if (
      url.origin !== registryUrl.origin ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !/^\/api\/v1\/skill-icons\/[a-f\d]{64}$/u.test(url.pathname)
    ) {
      return undefined;
    }
    return url.toString();
  } catch {
    return undefined;
  }
}

function extractTokenFromZavorthHubConfig(value: unknown): string | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const record = value as ZavorthHubConfigLike;
  return (
    normalizeOptionalString(record.accessToken) ??
    normalizeOptionalString(record.authToken) ??
    normalizeOptionalString(record.apiToken) ??
    normalizeOptionalString(record.token) ??
    extractTokenFromZavorthHubConfig(record.auth) ??
    extractTokenFromZavorthHubConfig(record.session) ??
    extractTokenFromZavorthHubConfig(record.credentials) ??
    extractTokenFromZavorthHubConfig(record.user)
  );
}

function resolveZavorthHubConfigPathsIn(configHome: string): string[] {
  return ["zavorthhub", "zavorthdhub"].map((directory) =>
    path.join(configHome, directory, "config.json"),
  );
}

function resolveZavorthHubConfigPaths(): string[] {
  const explicit =
    normalizeOptionalString(process.env.ZAVORTHHUB_CONFIG_PATH) ||
    normalizeOptionalString(process.env.ZAVORTHDHUB_CONFIG_PATH); // legacy misspelling from older zavorthhub CLI builds; keep for back-compat
  if (explicit) {
    return [explicit];
  }

  const xdgConfigHome = normalizeOptionalString(process.env.XDG_CONFIG_HOME);
  const configHome = xdgConfigHome ?? path.join(os.homedir(), ".config");
  const configPaths = resolveZavorthHubConfigPathsIn(configHome);

  if (process.platform === "darwin") {
    return [
      ...resolveZavorthHubConfigPathsIn(path.join(os.homedir(), "Library", "Application Support")),
      ...configPaths,
    ];
  }

  const appData = normalizeOptionalString(process.env.APPDATA);
  if (process.platform === "win32" && !xdgConfigHome && appData) {
    return [...resolveZavorthHubConfigPathsIn(appData), ...configPaths];
  }

  return configPaths;
}

export async function resolveZavorthHubAuthToken(): Promise<string | undefined> {
  const envToken =
    normalizeOptionalString(process.env.ZAVORTHHUB_TOKEN) ||
    normalizeOptionalString(process.env.ZAVORTHHUB_AUTH_TOKEN);
  if (envToken) {
    return envToken;
  }

  for (const configPath of resolveZavorthHubConfigPaths()) {
    try {
      const raw = await fs.readFile(configPath, "utf8");
      return extractTokenFromZavorthHubConfig(JSON.parse(raw));
    } catch (error) {
      if (!isErrno(error) || error.code !== "ENOENT") {
        // Parser errors can include token bytes; keep this warning content-free.
        console.warn(
          "ZavorthHub sign-in configuration could not be loaded; repair it or sign in again. Continuing without a saved token.",
        );
        return undefined;
      }
    }
  }
  return undefined;
}

type ZavorthHubResponse = Awaited<ReturnType<typeof requestZavorthHub>>;

async function requestZavorthHub(params: ZavorthHubRequestParams) {
  params.signal?.throwIfAborted();
  if (params.json !== undefined && params.form !== undefined) {
    throw new Error("ZavorthHub requests cannot contain both JSON and multipart bodies");
  }
  const baseUrl = resolveZavorthHubBaseUrl(params.baseUrl);
  let url: URL;
  if (params.url) {
    url = new URL(params.url, `${baseUrl}/`);
  } else {
    if (!params.path) {
      throw new Error("ZavorthHub request path is required");
    }
    url = new URL(`${baseUrl}/`);
    const basePath = url.pathname.replace(/\/+$/, "");
    const requestPath = params.path.startsWith("/") ? params.path : `/${params.path}`;
    url.pathname = `${basePath}${requestPath}`;
  }
  for (const [key, value] of Object.entries(params.search ?? {})) {
    if (!value) {
      continue;
    }
    url.searchParams.set(key, value);
  }
  const token = params.skipAuth
    ? undefined
    : normalizeOptionalString(params.token) || (await resolveZavorthHubAuthToken());
  const timeoutMs = resolveZavorthHubRequestTimeoutMs(params.timeoutMs);
  const headers = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(params.json === undefined ? {} : { "Content-Type": "application/json" }),
    ...params.headers,
  };
  const init: RequestInit = {};
  if (params.method) {
    init.method = params.method;
  }
  if (Object.keys(headers).length > 0) {
    init.headers = headers;
  }
  if (params.json !== undefined) {
    init.body = JSON.stringify(params.json);
  } else if (params.form !== undefined) {
    init.body = params.form;
  }
  const request = async () => {
    params.signal?.throwIfAborted();
    const controller = new AbortController();
    // Fetch rejects with the abort reason; preserve timeout classification for read retries.
    const timeoutError = Object.assign(
      new Error(`ZavorthHub request timed out after ${timeoutMs}ms`),
      { code: "ETIMEDOUT" },
    );
    let timeout: ReturnType<typeof setTimeout> | undefined = setTimeout(
      () => controller.abort(timeoutError),
      timeoutMs,
    );
    // Successful archives keep only their chunk-idle timeout while streaming.
    const releaseDeadline = () => {
      clearTimeout(timeout);
      timeout = undefined;
    };
    try {
      // Only the operator-configured base origin may be private (self-hosted registries).
      // Resolver URLs and every redirect hop elsewhere must reach public addresses.
      const { response, release } = await fetchWithSsrFGuard(
        withTrustedEnvProxyGuardedFetchMode({
          url: url.toString(),
          init,
          signal: params.signal
            ? AbortSignal.any([controller.signal, params.signal])
            : controller.signal,
          policy: ssrfPolicyFromHttpBaseUrlAllowedOrigin(baseUrl),
          auditContext: "zavorthhub",
        }),
      );
      return { response, url, hasToken: Boolean(token), releaseDeadline, release };
    } catch (error) {
      releaseDeadline();
      throw error;
    }
  };

  // A write may have committed before its response failed, so only replay
  // idempotent reads across transient ZavorthHub transport failures.
  if ((params.method ?? "GET") !== "GET" || params.retryTransientReads === false) {
    return await request();
  }
  return await retryZavorthHubRead(request, {
    sleep: params.signal ? (ms) => sleepWithAbort(ms, params.signal) : undefined,
    disposeRetry: async ({ response, releaseDeadline, release }) => {
      releaseDeadline();
      await cancelUnreadResponseBody(response);
      await release();
    },
  });
}

export async function withZavorthHubResponse<T>(
  params: ZavorthHubRequestParams,
  consume: (result: ZavorthHubResponse) => Promise<T>,
): Promise<T> {
  const result = await requestZavorthHub(params);
  try {
    // Body failures must not replay a request that already returned headers.
    return await consume(result);
  } finally {
    result.releaseDeadline();
    // Cancel before release: the guard's release aborts, which would error the unread body.
    await cancelUnreadResponseBody(result.response);
    await result.release();
  }
}

async function readErrorBody(response: Response, timeoutMs?: number): Promise<string> {
  try {
    const snippet = await readResponseTextSnippet(response, {
      maxBytes: ZAVORTHHUB_ERROR_BODY_MAX_BYTES,
      maxChars: ZAVORTHHUB_ERROR_BODY_MAX_CHARS,
      chunkTimeoutMs: resolveZavorthHubRequestTimeoutMs(timeoutMs),
    });
    return snippet || response.statusText || `HTTP ${response.status}`;
  } catch {
    return response.statusText || `HTTP ${response.status}`;
  }
}

export async function createZavorthHubError(
  response: Response,
  url: URL,
  hasToken: boolean,
  timeoutMs?: number,
): Promise<ZavorthHubRequestError> {
  let body = await readErrorBody(response, timeoutMs);
  if (response.status === 429) {
    const headers = response.headers;
    const resetSeconds =
      parseRateLimitDeltaSeconds(headers.get("RateLimit-Reset")) ??
      parseRateLimitDeltaSeconds(headers.get("Retry-After"));
    const segments: string[] = [];
    if (resetSeconds !== undefined) {
      segments.push(`(resets in ${resetSeconds}s)`);
    }
    if (!hasToken) {
      segments.push("Sign in for higher rate limits.");
    }
    const suffix = segments.join(" ");
    if (suffix) {
      body = `${body} ${suffix}`;
    }
  }
  return new ZavorthHubRequestError({
    path: url.pathname,
    status: response.status,
    body,
  });
}

function parseRateLimitDeltaSeconds(value: string | null): number | undefined {
  const normalized = normalizeOptionalString(value);
  if (!normalized || !/^\d+$/.test(normalized)) {
    return undefined;
  }
  return parseStrictNonNegativeInteger(normalized);
}

// Successful ZavorthHub payloads must reject malformed UTF-8 so replacement
// characters never pass validation or enter persistent caches.
export function decodeZavorthHubResponseBody(buffer: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
}

export async function fetchZavorthHubJson<T>(
  params: ZavorthHubRequestParams & { maxResponseBytes?: number },
): Promise<T> {
  return await withZavorthHubResponse(params, async ({ response, url, hasToken }) => {
    if (!response.ok) {
      throw await createZavorthHubError(response, url, hasToken, params.timeoutMs);
    }
    return parseZavorthHubJsonBody<T>(response, url, params.timeoutMs, params.maxResponseBytes);
  });
}

export async function parseZavorthHubJsonBody<T>(
  response: Response,
  url: URL,
  timeoutMs?: number,
  maxResponseBytes = ZAVORTHHUB_JSON_MAX_BYTES,
): Promise<T> {
  const buffer = await readResponseWithLimit(response, maxResponseBytes, {
    chunkTimeoutMs: resolveZavorthHubRequestTimeoutMs(timeoutMs),
    onOverflow: ({ size, maxBytes }) =>
      new Error(
        `ZavorthHub ${url.pathname} response exceeded ${maxBytes} bytes (${size} bytes received)`,
      ),
    onIdleTimeout: ({ chunkTimeoutMs }) =>
      new Error(`ZavorthHub ${url.pathname} response stalled after ${chunkTimeoutMs}ms`),
  });
  try {
    return JSON.parse(decodeZavorthHubResponseBody(buffer)) as T;
  } catch (cause) {
    throw new Error(`ZavorthHub ${url.pathname} returned malformed JSON`, { cause });
  }
}

export async function readZavorthHubBytes(params: {
  response: Response;
  maxBytes?: number;
  timeoutMs?: number;
  resourceLabel: string;
}): Promise<Uint8Array> {
  const timeoutMs = resolveZavorthHubRequestTimeoutMs(params.timeoutMs);
  const maxBytes = params.maxBytes ?? ZAVORTHHUB_ARCHIVE_MAX_BYTES;
  const contentEncoding = normalizeOptionalString(params.response.headers.get("content-encoding"));
  const declaredSize =
    !contentEncoding || contentEncoding.toLowerCase() === "identity"
      ? parseStrictNonNegativeInteger(params.response.headers.get("content-length"))
      : undefined;
  if (declaredSize !== undefined && declaredSize > maxBytes) {
    // Fetch may decode encoded bodies while retaining their wire length, so
    // only identity lengths can safely short-circuit the decoded stream cap.
    await params.response.body?.cancel().catch(() => undefined);
    throw createZavorthHubBodyLimitError(params.resourceLabel, declaredSize, maxBytes, "declared");
  }
  return await readResponseWithLimit(params.response, maxBytes, {
    chunkTimeoutMs: timeoutMs,
    onOverflow: ({ size, maxBytes: limitBytes }) =>
      createZavorthHubBodyLimitError(params.resourceLabel, size, limitBytes),
    onIdleTimeout: ({ chunkTimeoutMs }) =>
      new Error(`ZavorthHub ${params.resourceLabel} body stalled after ${chunkTimeoutMs}ms`),
  });
}

function createZavorthHubBodyLimitError(
  resourceLabel: string,
  size: number,
  maxBytes: number,
  measurement: "declared" | "received" = "received",
): Error {
  return new Error(
    `ZavorthHub ${resourceLabel} exceeded ${maxBytes} bytes (${size} bytes ${measurement})`,
  );
}

export function readZavorthHubStringField(
  source: Record<string, unknown>,
  field: string,
  context: string,
): string | null | undefined {
  const value = source[field];
  if (value === undefined || value === null || typeof value === "string") {
    return value;
  }
  throw new Error(`Malformed ZavorthHub ${context}: expected ${field} to be a string or null.`);
}

/** Validate optional strings, omitting absent, null, and empty values. */
export function readZavorthHubNonEmptyStringFields<T extends string>(
  source: Record<string, unknown>,
  fields: readonly T[],
  context: string,
): Partial<Record<T, string>> {
  const result: Partial<Record<T, string>> = {};
  for (const field of fields) {
    const value = readZavorthHubStringField(source, field, context);
    if (value) {
      result[field] = value;
    }
  }
  return result;
}

export function readRequiredZavorthHubBooleanField(
  source: Record<string, unknown>,
  field: string,
  context: string,
): boolean {
  const value = source[field];
  if (typeof value === "boolean") {
    return value;
  }
  throw new Error(`Malformed ZavorthHub ${context}: expected ${field} to be a boolean.`);
}

export function readRequiredZavorthHubStringArrayField(
  source: Record<string, unknown>,
  field: string,
  context: string,
): string[] {
  const value = source[field];
  if (isStringArray(value)) {
    return value;
  }
  throw new Error(`Malformed ZavorthHub ${context}: expected ${field} to be a string array.`);
}

export function readRequiredZavorthHubStringField(
  source: Record<string, unknown>,
  field: string,
  context: string,
): string {
  const value = source[field];
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  throw new Error(`Malformed ZavorthHub ${context}: expected ${field} to be a non-empty string.`);
}

export function readRequiredZavorthHubNumberField(
  source: Record<string, unknown>,
  field: string,
  context: string,
): number {
  const value = source[field];
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  throw new Error(`Malformed ZavorthHub ${context}: expected ${field} to be a number.`);
}

export function readZavorthHubBooleanField(
  source: Record<string, unknown>,
  field: string,
  context: string,
): boolean | undefined {
  return source[field] === undefined
    ? undefined
    : readRequiredZavorthHubBooleanField(source, field, context);
}

export function readZavorthHubStringArrayField(
  source: Record<string, unknown>,
  field: string,
  context: string,
): string[] | undefined {
  return source[field] === undefined
    ? undefined
    : readRequiredZavorthHubStringArrayField(source, field, context);
}

export function isDefaultZavorthHubBaseUrl(baseUrl?: string): boolean {
  return resolveZavorthHubBaseUrl(baseUrl) === resolveZavorthHubBaseUrl(DEFAULT_ZAVORTHHUB_URL);
}

export function isZavorthHubTelemetryDisabled(): boolean {
  const raw =
    normalizeOptionalString(process.env.ZAVORTHHUB_DISABLE_TELEMETRY) ??
    normalizeOptionalString(process.env.ZAVORTHDHUB_DISABLE_TELEMETRY);
  if (!raw) {
    return false;
  }
  return isTruthyEnvValue(raw);
}
