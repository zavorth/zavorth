import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidationFailure, validateBody } from "@/shared/validation/helpers";
import {
  getProviderConnectionById,
  updateProviderConnection,
  isCloudEnabled,
  resolveProxyForConnection,
} from "@/lib/localDb";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import { logger } from '@/shared/utils/logger';

import { syncToCloud } from "@/lib/cloudSync";
import { validateProviderApiKey } from "@/lib/providers/validation";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { getCliRuntimeStatus } from "@/shared/services/cliRuntime";
import { asErrorLike } from '../../../../../../utils/errorLike';
// Use the shared open-sse token refresh with built-in dedup/race-condition cache
import { getAccessToken } from "@zavorth/ai-gateway/open-sse/services/tokenRefresh.js";
import { saveCallLog } from "@/lib/usageDb";
import { logProxyEvent } from "@/lib/proxyLogger";
import { runWithProxyContext } from "@zavorth/ai-gateway/open-sse/utils/proxyFetch.js";
import {
  AccessRouteResolutionService,
  type AccessRouteConnectionInput,
  type AccessRouteHealthInput,
} from "../../../../../../domain/providers/catalog/AccessRouteResolutionService.js";

// Local connection record type derived from getProviderConnectionById return shape
interface ConnectionRecord {
  id: string | null;
  provider: string | null;
  authType: string | null;
  apiKey: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: string | null;
  tokenExpiresAt: string | null;
  providerSpecificData: Record<string, unknown> | null;
  isActive: boolean;
  testStatus: string | null;
  lastError: string | null;
  lastTested: string | null;
  defaultModel: string | null;
  rateLimitedUntil: string | null;
}

// Proxy resolution result
interface ProxyResolution {
  proxy: string | null;
  level: string;
  levelId: string | null;
}

// CLI runtime status returned by getCliRuntimeStatus
interface CliRuntimeStatus {
  installed: boolean;
  runnable: boolean;
  command: string | null;
  commandPath: string | null;
  reason: string | null;
  runtimeMode: string;
  requiresBinary: boolean;
}

// Extended runtime status that may include diagnosis after error enrichment
interface RuntimeWithDiagnosis extends CliRuntimeStatus {
  diagnosis?: {
    type: string;
    source: string;
    message: string | null;
    code: string | null;
  };
  error?: string;
}

// OAuth tokens returned after refresh
interface RefreshedTokens {
  accessToken: string;
  expiresIn?: number;
  refreshToken?: string;
}

// Diagnosis object shape
interface Diagnosis {
  type: string;
  source: string;
  message: string | null;
  code: string | null;
}

// Test result shape shared across OAuth and API-key test paths
interface TestResult {
  valid: boolean;
  error: string | null;
  refreshed?: boolean;
  newTokens?: RefreshedTokens | null;
  warning?: string | null;
  statusCode?: number;
  diagnosis?: Diagnosis;
}

// OAuth test endpoint configuration. Entries either rely on the token
// expiry check alone (checkExpiry) or call a provider userinfo endpoint
// (url/method/authHeader/authPrefix, with optional extraHeaders).
interface OAuthTestConfig {
  checkExpiry?: boolean;
  refreshable?: boolean;
  url?: string;
  method?: string;
  authHeader?: string;
  authPrefix?: string;
  extraHeaders?: Record<string, string>;
}

// OAuth provider test endpoints
const OAUTH_TEST_CONFIG: Record<string, OAuthTestConfig> = {
  claude: {
    // Claude doesn't have userinfo, we verify token exists and not expired
    checkExpiry: true,
    refreshable: true,
  },
  codex: {
    // Codex OAuth tokens are ChatGPT session tokens, NOT standard OpenAI API keys.
    // They don't work with api.openai.com/v1/models (returns 403 "Access denied").
    // Use checkExpiry mode instead — actual connectivity is validated via Usage/Limits.
    checkExpiry: true,
    refreshable: true,
  },
  "gemini-cli": {
    url: "https://www.googleapis.com/oauth2/v1/userinfo...alt=json",
    method: "GET",
    authHeader: "Authorization",
    authPrefix: "Bearer ",
    refreshable: true,
  },
  zavorthBridge: {
    url: "https://www.googleapis.com/oauth2/v1/userinfo...alt=json",
    method: "GET",
    authHeader: "Authorization",
    authPrefix: "Bearer ",
    refreshable: true,
  },
  github: {
    url: "https://api.github.com/user",
    method: "GET",
    authHeader: "Authorization",
    authPrefix: "Bearer ",
    extraHeaders: { "User-Agent": "ZavorthGateway", Accept: "application/vnd.github+json" },
  },
  iflow: {
    // iFlow's getUserInfo endpoint returns 400 without a specific format.
    // Use checkExpiry instead — actual connectivity is validated via real requests.
    checkExpiry: true,
    refreshable: true,
  },
  qwen: {
    // DashScope (previously portal.qwen.ai) /v1/models might return 404 or auth issues.
    // Use checkExpiry instead — actual connectivity is validated via real requests.
    checkExpiry: true,
    refreshable: true,
  },
  cursor: {
    checkExpiry: true,
  },
  "kimi-coding": {
    checkExpiry: true,
    refreshable: true,
  },
  kilocode: {
    // Kilo OAuth does not expose a stable user-info endpoint in all environments.
    // Validate using token presence/expiry as a lightweight auth check.
    checkExpiry: true,
  },
  cline: {
    // Cline's /api/v1/models endpoint frequently returns stale auth errors even
    // with fresh tokens. Use checkExpiry instead — actual connectivity is validated
    // via real requests.
    checkExpiry: true,
    refreshable: true,
  },
  kiro: {
    checkExpiry: true,
    refreshable: true,
  },
};

const CLI_RUNTIME_PROVIDER_MAP: Record<string, string> = {
  cline: "cline",
  kilocode: "kilo",
  qoder: "qoder",
};

function toAccessRouteConnectionInput(connection: ConnectionRecord | null): AccessRouteConnectionInput {
  const providerSpecificData =
    connection?.providerSpecificData && typeof connection.providerSpecificData === "object"
      ? connection.providerSpecificData
      : null;
  return {
    id: connection?.id || null,
    provider: connection?.provider || null,
    providerName: connection?.provider || null,
    authType: connection?.authType || null,
    isActive: connection?.isActive !== false,
    apiKey: connection?.apiKey || null,
    accessToken: connection?.accessToken || null,
    refreshToken: connection?.refreshToken || null,
    providerSpecificData,
    defaultModel: connection?.defaultModel || null,
    testStatus: connection?.testStatus || null,
    lastError: connection?.lastError || null,
    lastTested: connection?.lastTested || null,
  };
}

function resolveAccessRouteForConnection(
  connection: ConnectionRecord,
  health: AccessRouteHealthInput
) {
  const resolution = new AccessRouteResolutionService().resolveRoutes({
    includeAdvanced: true,
    connections: [toAccessRouteConnectionInput(connection)],
    health: {
      [String(connection?.provider || "")]: health,
    },
  });
  const provider = String(connection?.provider || "").trim().toLowerCase();
  return resolution.routes.find((route) => {
    return route.id.toLowerCase() === provider
      || route.providerId.toLowerCase() === provider
      || route.providerName.toLowerCase() === provider
      || route.aliases.map((alias) => alias.toLowerCase()).includes(provider);
  }) || null;
}

/** POST body is optional; when present, only known fields are validated. */
const providerConnectionTestBodySchema = z.object({
  validationModelId: z.string().max(500).optional(),
});

function toSafeMessage(value: unknown, fallback = "Unknown error"): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed || fallback;
}

function makeDiagnosis(
  type: string,
  source: string,
  message: string | null,
  code: string | null = null
) {
  return {
    type,
    source,
    message: message || null,
    code: code ?? null,
  };
}

function classifyFailure({
  error,
  statusCode = null,
  refreshFailed = false,
  unsupported = false,
}: {
  error: string | null;
  statusCode?: number | null;
  refreshFailed?: boolean;
  unsupported?: boolean;
}) {
  const message = toSafeMessage(error, "Connection test failed");
  const normalized = message.toLowerCase();
  const numericStatus = Number.isFinite(statusCode) ? Number(statusCode) : null;

  if (unsupported) {
    return makeDiagnosis("unsupported", "validation", message, "unsupported");
  }

  if (refreshFailed || normalized.includes("refresh failed")) {
    return makeDiagnosis("token_refresh_failed", "oauth", message, "refresh_failed");
  }

  if (numericStatus === 401 || numericStatus === 403) {
    return makeDiagnosis("upstream_auth_error", "upstream", message, String(numericStatus));
  }

  if (numericStatus === 429) {
    return makeDiagnosis("upstream_rate_limited", "upstream", message, "429");
  }

  if (numericStatus && numericStatus >= 500) {
    return makeDiagnosis("upstream_unavailable", "upstream", message, String(numericStatus));
  }

  if (normalized.includes("token expired") || normalized.includes("expired")) {
    return makeDiagnosis("token_expired", "oauth", message, "token_expired");
  }

  if (
    normalized.includes("invalid api key") ||
    normalized.includes("token invalid") ||
    normalized.includes("revoked") ||
    normalized.includes("access denied") ||
    normalized.includes("unauthorized") ||
    normalized.includes("forbidden")
  ) {
    return makeDiagnosis(
      "upstream_auth_error",
      "upstream",
      message,
      numericStatus ? String(numericStatus) : "auth_failed"
    );
  }

  if (
    normalized.includes("rate limit") ||
    normalized.includes("quota") ||
    normalized.includes("too many requests")
  ) {
    return makeDiagnosis(
      "upstream_rate_limited",
      "upstream",
      message,
      numericStatus ? String(numericStatus) : "rate_limited"
    );
  }

  if (
    normalized.includes("fetch failed") ||
    normalized.includes("network") ||
    normalized.includes("timeout") ||
    normalized.includes("econn") ||
    normalized.includes("enotfound") ||
    normalized.includes("socket")
  ) {
    return makeDiagnosis("network_error", "upstream", message, "network_error");
  }

  return makeDiagnosis(
    "upstream_error",
    "upstream",
    message,
    numericStatus ? String(numericStatus) : "upstream_error"
  );
}

async function getProviderRuntimeStatus(connection: ConnectionRecord): Promise<RuntimeWithDiagnosis | null> {
  const provider = typeof connection?.provider === "string" ? connection.provider : "";
  let toolId: string | null = CLI_RUNTIME_PROVIDER_MAP[provider] ?? null;
  if (provider === "qoder" && connection?.authType !== "apikey") {
    toolId = null;
  }
  if (!toolId) return null;

  try {
    const runtime = await getCliRuntimeStatus(toolId);
    if (runtime.installed && runtime.runnable) {
      return runtime;
    }

    const runtimeMessage = runtime.installed ? `Local CLI runtime is installed but not runnable (${runtime.reason || "healthcheck_failed"})`
      : "Local CLI runtime is not installed";

    return {
      ...runtime,
      diagnosis: makeDiagnosis(
        "runtime_error",
        "local",
        runtimeMessage,
        runtime.reason || "runtime_error"
      ),
      error: runtimeMessage,
    };
  } catch (error: unknown) {
    asErrorLike(error);
    const errObj = error instanceof Error ? error : new Error(String(error));
    const runtimeMessage = `Failed to check local CLI runtime: ${errObj.message || "runtime_check_failed"}`;
    return {
      installed: false,
      runnable: false,
      command: null,
      commandPath: null,
      reason: "runtime_check_failed",
      runtimeMode: "cli",
      requiresBinary: false,
      diagnosis: makeDiagnosis("runtime_error", "local", runtimeMessage, "runtime_check_failed"),
      error: runtimeMessage,
    };
  }
}

/**
 * Refresh OAuth token using the shared open-sse getAccessToken.
 * This shares the in-flight promise cache with the SSE layer,
 * preventing race conditions where two code paths attempt to
 * refresh the same token concurrently.
 *
 * /returns {object} { accessToken, expiresIn, refreshToken } or null if failed
 */
async function refreshOAuthToken(connection: ConnectionRecord): Promise<RefreshedTokens | null> {
  const { provider, refreshToken } = connection;
  if (!refreshToken) return null;
  // getAccessToken requires a concrete provider; without one no refresh
  // path exists and the caller treats the outcome as a failed refresh.
  if (!provider) return null;

  try {
    // Kiro needs extra fields the generic function expects
    const credentials = {
      accessToken: connection.accessToken || undefined,
      refreshToken,
      expiresAt: connection.expiresAt || undefined,
      providerSpecificData: connection.providerSpecificData || {},
    };

    const result = await getAccessToken(provider, credentials);
    if (!result.accessToken) return null;
    return {
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      refreshToken: result.refreshToken || refreshToken,
    };
  } catch (error: unknown) {
    const err = asErrorLike(error);
    const errObj = err instanceof Error ? err : new Error(String(err));
    logger.info(`Error refreshing ${provider} token:`, errObj.message);
    return null;
  }
}

/**
 * Check if token is expired or about to expire (within 5 minutes)
 */
function isTokenExpired(connection: ConnectionRecord): boolean {
  const expiresAtValue = connection.expiresAt || connection.tokenExpiresAt;
  if (!expiresAtValue) return false;
  const expiresAt = new Date(expiresAtValue).getTime();
  const buffer = 5 * 60 * 1000; // 5 minutes
  return expiresAt <= Date.now() + buffer;
}

/**
 * Sync to cloud if enabled
 */
async function syncToCloudIfEnabled() {
  try {
    const cloudEnabled = await isCloudEnabled();
    if (!cloudEnabled) return;

    const machineId = await getConsistentMachineId();
    await syncToCloud(machineId);
  } catch (error: unknown) {logger.info("Error syncing to cloud after token refresh:", error);
  }
}

/**
 * Test OAuth connection by calling provider API
 * Auto-refreshes token if expired
 * /returns {{ valid: boolean, error: string|null, refreshed: boolean, newTokens: object|null }}
 */
async function testOAuthConnection(connection: ConnectionRecord): Promise<TestResult> {
  const config = connection.provider ? OAUTH_TEST_CONFIG[connection.provider] : undefined;

  if (!config) {
    const error = "Provider test not supported";
    return {
      valid: false,
      error,
      refreshed: false,
      diagnosis: classifyFailure({ error, unsupported: true }),
    };
  }

  // Check if token exists
  if (!connection.accessToken) {
    // If the refresh token is also missing on a refreshable provider,
    // this means re-authentication is needed (e.g. after refresh_token_reused)
    if (config.refreshable && !connection.refreshToken) {
      const error = "Refresh token expired. Please re-authenticate this account.";
      return {
        valid: false,
        error,
        refreshed: false,
        diagnosis: makeDiagnosis("reauth_required", "oauth", error, "reauth_required"),
      };
    }
    const error = "No access token";
    return {
      valid: false,
      error,
      refreshed: false,
      diagnosis: makeDiagnosis("auth_missing", "local", error, "missing_access_token"),
    };
  }

  let accessToken = connection.accessToken;
  let refreshed = false;
  let newTokens = null;

  // Auto-refresh if token is expired and provider supports refresh
  const tokenExpired = isTokenExpired(connection);
  if (config.refreshable && tokenExpired && connection.refreshToken) {
    const tokens = await refreshOAuthToken(connection);
    if (tokens) {
      accessToken = tokens.accessToken;
      refreshed = true;
      newTokens = tokens;
    } else {
      // Refresh failed
      const error = "Token expired and refresh failed";
      return {
        valid: false,
        error,
        refreshed: false,
        diagnosis: classifyFailure({ error, refreshFailed: true }),
      };
    }
  }

  // For providers that only check expiry (no test endpoint available)
  if (config.checkExpiry) {
    // If we already refreshed successfully, token is valid
    if (refreshed) {
      return {
        valid: true,
        error: null,
        refreshed,
        newTokens,
        diagnosis: makeDiagnosis("ok", "oauth", null, null),
      };
    }
    // Check if token is expired (no refresh available)
    if (tokenExpired) {
      const error = "Token expired";
      return {
        valid: false,
        error,
        refreshed: false,
        diagnosis: classifyFailure({ error }),
      };
    }
    return {
      valid: true,
      error: null,
      refreshed: false,
      newTokens: null,
      diagnosis: makeDiagnosis("ok", "local", null, null),
    };
  }

  // Call test endpoint
  const testUrl = config.url;
  const testMethod = config.method;
  const authHeader = config.authHeader;
  if (testUrl === undefined || testMethod === undefined || authHeader === undefined) {
    // Unreachable for the entries declared above: every non-checkExpiry
    // entry declares a full endpoint. Honest guard for the type system,
    // reported with the same unsupported-provider outcome as unknown ids.
    const error = "Provider test not supported";
    return {
      valid: false,
      error,
      refreshed,
      diagnosis: classifyFailure({ error, unsupported: true }),
    };
  }

  try {
    const headers = {
      [authHeader]: `${config.authPrefix ?? ""}${accessToken}`,
      ...config.extraHeaders,
    };

    const res = await fetch(testUrl, {
      method: testMethod,
      headers,
    });

    if (res.ok) {
      return {
        valid: true,
        error: null,
        refreshed,
        newTokens,
        diagnosis: makeDiagnosis("ok", "upstream", null, null),
      };
    }

    // If 401/403 and we haven't tried refresh yet, only attempt refresh
    // if the token is actually expired. This prevents corrupting valid tokens
    // when the upstream returns transient 401/403 errors (rate-limiting, etc.).
    if (
      (res.status === 401 || res.status === 403) &&
      !refreshed &&
      isTokenExpired(connection) &&
      connection.refreshToken &&
      typeof connection.refreshToken === "string"
    ) {
      const tokens = await refreshOAuthToken(connection);
      if (tokens) {
        // Retry with new token
        const retryRes = await fetch(testUrl, {
          method: testMethod,
          headers: {
            [authHeader]: `${config.authPrefix ?? ""}${tokens.accessToken}`,
            ...config.extraHeaders,
          },
        });

        if (retryRes.ok) {
          return {
            valid: true,
            error: null,
            refreshed: true,
            newTokens: tokens,
            diagnosis: makeDiagnosis("ok", "upstream", null, null),
          };
        }

        const error = `API returned ${retryRes.status} after token refresh`;
        return {
          valid: false,
          error,
          refreshed: true,
          statusCode: retryRes.status,
          diagnosis: classifyFailure({ error, statusCode: retryRes.status }),
        };
      }
      const error = "Token expired and refresh failed";
      return {
        valid: false,
        error,
        refreshed: false,
        statusCode: 401,
        diagnosis: classifyFailure({ error, statusCode: 401, refreshFailed: true }),
      };
    }

    const error =
      res.status === 401
        ? "Token invalid or revoked"
        : res.status === 403
          ? "Access denied"
          : `API returned ${res.status}`;

    return {
      valid: false,
      error,
      refreshed,
      statusCode: res.status,
      diagnosis: classifyFailure({ error, statusCode: res.status }),
    };
  } catch (error: unknown) { const err = asErrorLike(error); const errorMessage = toSafeMessage(err?.message, "Connection test failed");
    return {
      valid: false,
      error: errorMessage,
      refreshed,
      diagnosis: classifyFailure({ error: errorMessage }),
    };
  }
}

/**
 * Test API key connection
 */
async function testApiKeyConnection(connection: ConnectionRecord): Promise<TestResult> {
  if (!connection.apiKey) {
    const error = "Missing API key";
    return {
      valid: false,
      error,
      diagnosis: makeDiagnosis("auth_missing", "local", error, "missing_api_key"),
    };
  }

  const result = await validateProviderApiKey({
    // The callee rejects falsy providers with its own "Provider and API
    // key required" outcome; null providerSpecificData matches the
    // callee's declared contract by falling back to its {} default.
    provider: connection.provider ?? "",
    apiKey: connection.apiKey,
    providerSpecificData: connection.providerSpecificData ?? undefined,
  });

  if (result.unsupported) {
    const error = "Provider test not supported";
    return {
      valid: false,
      error,
      diagnosis: classifyFailure({ error, unsupported: true }),
    };
  }

  const error = result.valid ? null : result.error || "Invalid API key";
  const diagnosis = result.valid
    ? makeDiagnosis("ok", "upstream", null, null)
    : classifyFailure({ error });

  return {
    valid: !!result.valid,
    error,
    warning: result.warning || null,
    diagnosis,
  };
}

/**
 * Core test logic — reusable by test-batch without HTTP self-calls.
 * /param {string} connectionId
 * /param {string} validationModelId Optional custom model ID to test connection with
 * /returns {Promise<object>} Test result (same shape as the JSON response)
 */
export async function testSingleConnection(connectionId: string, validationModelId?: string) {
  const connection = (await getProviderConnectionById(connectionId)) as unknown as ConnectionRecord | null;

  if (!connection) {
    return { valid: false, error: "Connection not found", diagnosis: null, latencyMs: 0 };
  }

  const provider = typeof connection.provider === "string" ? connection.provider : "";
  if (!provider) {
    return {
      valid: false,
      error: "Connection provider is invalid",
      diagnosis: makeDiagnosis(
        "validation_error",
        "local",
        "Connection provider is invalid",
        "provider_invalid"
      ),
      latencyMs: 0,
    };
  }

  // Resolve proxy for this connection (key → combo → provider → global → direct)
  let proxyInfo: ProxyResolution | null = null;
  try {
    proxyInfo = await resolveProxyForConnection(connectionId);
  } catch (proxyErr: unknown) {
  asErrorLike(proxyErr);const proxyErrObj = proxyErr instanceof Error ? proxyErr : new Error(String(proxyErr));
    logger.info(`[ConnectionTest] Failed to resolve proxy for ${connectionId}:`, proxyErrObj.message);
  }

  let result;
  const startTime = Date.now();
  const runtime = await getProviderRuntimeStatus(connection);

  if (runtime?.diagnosis) {
    result = {
      valid: false,
      error: runtime.error ?? null,
      refreshed: false,
      diagnosis: runtime.diagnosis,
    };
  } else if (connection.authType === "apikey") {
    const enrichedConnection: ConnectionRecord = validationModelId
      ? {
          ...connection,
          providerSpecificData: {
            ...(connection.providerSpecificData || {}),
            validationModelId,
          } as Record<string, unknown>,
        }
      : connection;
    result = await runWithProxyContext(proxyInfo?.proxy || null, () =>
      testApiKeyConnection(enrichedConnection)
    );
  } else {
    result = await runWithProxyContext(proxyInfo?.proxy || null, () =>
      testOAuthConnection(connection)
    );
  }

  const latencyMs = Date.now() - startTime;

  // Build update data
  const now = new Date().toISOString();
  const diagnosis =
    result.diagnosis ||
    (result.valid
      ? makeDiagnosis("ok", "local", null, null)
      : classifyFailure({ error: result.error, statusCode: result.statusCode }));

  const updateData: Record<string, unknown> = {
    testStatus: result.valid ? "active" : "error",
    lastError: result.valid ? null : result.error,
    lastErrorAt: result.valid ? null : now,
    lastTested: now,
    lastErrorType: result.valid ? null : diagnosis.type,
    lastErrorSource: result.valid ? null : diagnosis.source,
    errorCode: result.valid ? null : diagnosis.code || result.statusCode || null,
    rateLimitedUntil: result.valid ? null : connection.rateLimitedUntil || null,
  };

  if (result.valid) {
    updateData.backoffLevel = 0;
  }

  // If token was refreshed, update tokens in DB
  if (result.refreshed && result.newTokens) {
    updateData.accessToken = result.newTokens.accessToken;
    if (result.newTokens.refreshToken) {
      updateData.refreshToken = result.newTokens.refreshToken;
    }
    if (result.newTokens.expiresIn) {
      updateData.expiresAt = new Date(Date.now() + result.newTokens.expiresIn * 1000).toISOString();
    }
  }

  // Update status in db
  await updateProviderConnection(connectionId, updateData);

  // Sync to cloud if token was refreshed
  if (result.refreshed) {
    await syncToCloudIfEnabled();
  }

  // Log to Logger tab (call_logs table)
  try {
    saveCallLog({
      method: "POST",
      path: "/api/providers/test",
      status: result.valid ? 200 : result.statusCode || 401,
      model: "connection-test",
      provider,
      connectionId,
      duration: latencyMs,
      error: result.valid ? null : result.error || null,
      sourceFormat: "test",
      targetFormat: "test",
    }).catch((err) => { logger.warn("[auto-fix] Empty catch block", err); });
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn("[auto-fix] Empty catch block", err); }

  // Log to Proxy tab (proxy_logs table)
  try {
    logProxyEvent({
      status: result.valid ? "success" : "error",
      proxy: proxyInfo?.proxy || null,
      level: proxyInfo?.level || "provider-test",
      levelId: proxyInfo?.levelId || null,
      provider,
      targetUrl: `${provider}/connection-test`,
      latencyMs,
      error: result.valid ? null : result.error || null,
      connectionId,
      comboId: null,
      account: connectionId?.slice(0, 8) || null,
      tlsFingerprint: false,
    });
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn("[auto-fix] Empty catch block", err); }

  return {
    valid: result.valid,
    error: result.error,
    warning: result.warning || null,
    refreshed: result.refreshed || false,
    diagnosis,
    accessRoute: resolveAccessRouteForConnection(connection, {
      ready: result.valid === true,
      status: result.valid === true ? "healthy" : "unhealthy",
      message: result.valid ? null : result.error || diagnosis.message || null,
      checkedAt: now,
    }),
    latencyMs,
    statusCode: result.statusCode || null,
    runtime: runtime || null,
    testedAt: now,
  };
}

// POST /api/providers/[id]/test - Test connection
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  try {
    const { id } = await params;

    let rawBody: unknown = {};
    try {
      rawBody = await request.json();
    } catch (error: unknown) {// Empty or non-JSON body — treat as {}
      logger.warn('[route] connection failed', error);
    }
    const validation = validateBody(providerConnectionTestBodySchema, rawBody);
    if (isValidationFailure(validation)) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    const { validationModelId } = validation.data;

    const data = await testSingleConnection(id, validationModelId);

    if (data.error === "Connection not found") {
      return NextResponse.json({ error: "Connection not found" }, { status: 404 });
    }

    return NextResponse.json(data);
  } catch (error: unknown) {logger.info("Error testing connection:", error);
    return NextResponse.json({ error: "Test failed" }, { status: 500 });
  }
}
