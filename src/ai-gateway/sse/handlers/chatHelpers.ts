import { getModelInfo } from "../services/model";
import { clearAccountError } from "../services/auth";
import * as log from "../utils/logger";
import { updateProviderCredentials } from "../services/tokenRefresh";
import {
  detectFormatFromEndpoint,
  errorResponse,
  getModelTargetFormat,
  getTargetFormat,
  handleChatCore,
  HTTP_STATUS,
  isTlsFingerprintActive,
  PROVIDER_ID_TO_ALIAS,
  runWithProxyContext,
  runWithTlsTracking,
  unavailableResponse,
} from "../compat/openSseCompat";
import { withZavorthSessionHeader } from "../transportPlane";

import { resolveProxyForConnection } from "@/lib/localDb";
import { getCircuitBreaker, CircuitBreakerOpenError } from "../../shared/utils/circuitBreaker";
import { isModelAvailable } from "../../domain/modelAvailability";
import { logProxyEvent } from "../../lib/proxyLogger";
import { logTranslationEvent } from "../../lib/translatorEvents";
import { asErrorLike } from '../../../utils/errorLike';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface ChatExecutionResult {
  success: boolean;
  status?: number;
  error?: string;
  response: Response;
}

interface CredentialsInfo {
  allRateLimited?: boolean;
  lastError?: string | null;
  lastErrorCode?: number | string | null;
  retryAfter?: number | string | null;
  retryAfterHuman?: string | null;
  connectionId?: string | null;
  apiKey?: string | null;
  accessToken?: string | null;
  refreshToken?: string | null;
  expiresAt?: string | null;
  projectId?: string | null;
  copilotToken?: string | null;
  providerSpecificData?: Record<string, unknown> | null;
  testStatus?: string | null;
  lastErrorType?: string | null;
  lastErrorSource?: string | null;
  errorCode?: number | string | null;
  rateLimitedUntil?: string | null;
  [key: string]: unknown;
}

function unwrapTlsTrackedResult(tracked: unknown): {
  result: ChatExecutionResult;
  tlsFingerprintUsed: boolean;
} {
  const record = tracked && typeof tracked === "object" ? (tracked as Record<string, unknown>) : {};
  const wrapped = record.result !== undefined ? record.result : tracked;
  return {
    result: asChatExecutionResult(wrapped),
    tlsFingerprintUsed: record.tlsFingerprintUsed === true,
  };
}

function asChatExecutionResult(value: unknown): ChatExecutionResult {
  if (!value || typeof value !== "object") {
    return {
      success: false,
      status: HTTP_STATUS.BAD_GATEWAY,
      error: "Chat core returned an invalid result",
      response: errorResponse(HTTP_STATUS.BAD_GATEWAY, "Chat core returned an invalid result"),
    };
  }

  const record = value as Record<string, unknown>;
  const response = record.response instanceof Response ? record.response : undefined;
  const status = typeof record.status === "number" ? record.status : response?.status;

  return {
    success: record.success === true,
    status,
    error: typeof record.error === "string" ? record.error : undefined,
    response:
      response ??
      errorResponse(
        HTTP_STATUS.BAD_GATEWAY,
        typeof record.error === "string" ? record.error : "Chat core returned no response"
      ),
  };
}

export async function resolveModelOrError(modelStr: string, body: Record<string, unknown>, endpointPath: string = "") {
  const modelInfo = await getModelInfo(modelStr);
  if (!modelInfo.provider) {
    if ((modelInfo as { errorType?: string }).errorType === "ambiguous_model") {
      const message =
        (modelInfo as { errorMessage?: string }).errorMessage ||
        `Ambiguous model '${modelStr}'. Use provider/model prefix (ex: gh/${modelStr} or cc/${modelStr}).`;
      log.warn("CHAT", message, {
        model: modelStr,
        candidates:
          (modelInfo as { candidateAliases?: string[]; candidateProviders?: string[] }).candidateAliases || (modelInfo as { candidateAliases?: string[]; candidateProviders?: string[] }).candidateProviders || [],
      });
      return { error: errorResponse(HTTP_STATUS.BAD_REQUEST, message) };
    }
    log.warn("CHAT", "Invalid model format", { model: modelStr });
    return { error: errorResponse(HTTP_STATUS.BAD_REQUEST, "Invalid model format") };
  }

  const { provider, model, extendedContext } = modelInfo;
  const sourceFormat = detectFormatFromEndpoint(body, endpointPath);
  const providerAlias = PROVIDER_ID_TO_ALIAS[provider] || provider;
  let targetFormat = getModelTargetFormat(providerAlias, model) || getTargetFormat(provider);
  if ((modelInfo as { apiFormat?: string }).apiFormat === "responses") {
    targetFormat = "openai-responses";
    log.info("ROUTING", `Custom model apiFormat=responses → targetFormat=openai-responses`);
  }

  const ctxTag = extendedContext && providerAlias === "claude" ? " [1m]" : "";
  if (modelStr !== `${provider}/${model}`) {
    log.info("ROUTING", `${modelStr} → ${provider}/${model}${ctxTag}`);
  } else {
    log.info("ROUTING", `Provider: ${provider}, Model: ${model}${ctxTag}`);
  }

  return { provider, model, sourceFormat, targetFormat, extendedContext };
}

export function checkPipelineGates(
  provider: string,
  model: string,
  options: { ignoreCircuitBreaker?: boolean; ignoreModelCooldown?: boolean } = {}
) {
  const modelAvailable = isModelAvailable(provider, model);
  if (!modelAvailable && options.ignoreModelCooldown) {
    log.info("AVAILABILITY", `${provider}/${model} cooldown bypassed for combo live test`);
  } else if (!modelAvailable) {
    log.warn("AVAILABILITY", `${provider}/${model} is in cooldown, rejecting request`);
    return unavailableResponse(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      `Model ${provider}/${model} is temporarily unavailable (cooldown)`,
      30
    );
  }

  const breaker = getCircuitBreaker(provider, {
    failureThreshold: 5,
    resetTimeout: 30000,
    onStateChange: (name: string, from: string, to: string) =>
      log.info("CIRCUIT", `${name}: ${from} → ${to}`),
  });
  if (options.ignoreCircuitBreaker && !breaker.canExecute()) {
    log.info("CIRCUIT", `Bypassing OPEN circuit breaker for combo live test: ${provider}`);
  } else if (!breaker.canExecute()) {
    log.warn("CIRCUIT", `Circuit breaker OPEN for ${provider}, rejecting request`);
    return unavailableResponse(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      `Provider ${provider} circuit breaker is open`,
      30
    );
  }

  return null;
}


export async function executeChatWithBreaker({
  bypassCircuitBreaker,
  breaker,
  body,
  provider,
  model,
  refreshedCredentials,
  proxyInfo,
  log: handlerLog,
  clientRawRequest,
  credentials,
  apiKeyInfo,
  userAgent,
  comboName,
  comboStrategy,
  isCombo,
  extendedContext,
}): Promise<{ result: ChatExecutionResult; tlsFingerprintUsed: boolean }> {
  

  try {
    const chatFn: () => Promise<unknown> = () =>
      runWithProxyContext(proxyInfo?.proxy || null, () =>
        handleChatCore({
          body: { ...body, model: `${provider}/${model}` },
          modelInfo: { provider, model, extendedContext },
          credentials: refreshedCredentials,
          log: handlerLog,
          clientRawRequest,
          connectionId: credentials.connectionId,
          apiKeyInfo,
          userAgent,
          comboName,
          comboStrategy,
          isCombo,
          onCredentialsRefreshed: async (newCreds: Record<string, unknown>) => {
            await updateProviderCredentials(credentials.connectionId, {
              accessToken: newCreds.accessToken,
              refreshToken: newCreds.refreshToken,
              providerSpecificData: newCreds.providerSpecificData,
              testStatus: "active",
            });
          },
          onRequestSuccess: async () => {
            await clearAccountError(credentials.connectionId, credentials);
          },
        })
      );

    if (bypassCircuitBreaker) {
      if (!proxyInfo?.proxy && isTlsFingerprintActive()) {
        const tracked = await runWithTlsTracking(`${provider}/${model}`, chatFn);
        return unwrapTlsTrackedResult(tracked);
      }

      const result = asChatExecutionResult(await chatFn());
      return { result, tlsFingerprintUsed: false };
    }

    if (!proxyInfo?.proxy && isTlsFingerprintActive()) {
      const tracked = await breaker.execute(async () =>
        runWithTlsTracking(`${provider}/${model}`, chatFn)
      );
      return unwrapTlsTrackedResult(tracked);
    }

    const result = asChatExecutionResult(await breaker.execute(chatFn));
    return { result, tlsFingerprintUsed: false };
  } catch (cbErr: unknown) {
    const err = asErrorLike(cbErr);
    if (cbErr instanceof CircuitBreakerOpenError) {
      log.warn("CIRCUIT", `${provider} circuit open during retry: ${err.message}`);
      return {
        result: {
          success: false,
          response: unavailableResponse(
            HTTP_STATUS.SERVICE_UNAVAILABLE,
            `Provider ${provider} circuit breaker is open`,
            Math.ceil(cbErr.retryAfterMs / 1000)
          ),
          status: HTTP_STATUS.SERVICE_UNAVAILABLE,
        },
        tlsFingerprintUsed: false,
      };
    }

    if (err.code === "PROXY_UNREACHABLE" || /proxy unreachable/i.test(err.message || "")) {
      const detail = err.message || "Proxy unreachable";
      log.warn("PROXY", detail);
      return {
        result: {
          success: false,
          response: unavailableResponse(HTTP_STATUS.SERVICE_UNAVAILABLE, detail, 2),
          status: HTTP_STATUS.SERVICE_UNAVAILABLE,
          error: detail,
        },
        tlsFingerprintUsed: false,
      };
    }

    throw cbErr;
  }
}

export function handleNoCredentials(
  credentials: CredentialsInfo,
  excludeConnectionId: string | null,
  provider: string,
  model: string,
  lastError: string | null,
  lastStatus: number | null
) {
  if (credentials?.allRateLimited) {
    const errorMsg = lastError || credentials.lastError || "Unavailable";
    const status =
      lastStatus || Number(credentials.lastErrorCode) || HTTP_STATUS.SERVICE_UNAVAILABLE;
    log.warn("CHAT", `[${provider}/${model}] ${errorMsg} (${credentials.retryAfterHuman})`);
    return unavailableResponse(
      status,
      `[${provider}/${model}] ${errorMsg}`,
      typeof credentials.retryAfter === "number" ? credentials.retryAfter : undefined,
      credentials.retryAfterHuman ?? undefined
    );
  }
  if (!excludeConnectionId) {
    log.error("AUTH", `No credentials for provider: ${provider}`);
    return errorResponse(HTTP_STATUS.BAD_REQUEST, `No credentials for provider: ${provider}`);
  }
  log.warn("CHAT", "No more accounts available", { provider });
  return errorResponse(
    lastStatus || HTTP_STATUS.SERVICE_UNAVAILABLE,
    lastError || "All accounts unavailable"
  );
}

export async function safeResolveProxy(connectionId: string) {
  try {
    return await resolveProxyForConnection(connectionId);
  } catch (proxyErr: unknown) {
  const proxyErrLike = asErrorLike(proxyErr);log.debug("PROXY", `Failed to resolve proxy: ${proxyErrLike.message}`);
    return null;
  }
}

interface SafeLogEventsParams {
  result: {
    success: boolean;
    status?: number;
    error?: string;
  };
  proxyInfo: { proxy?: string; level?: string; levelId?: string } | null;
  proxyLatency: number;
  provider: string;
  model: string;
  sourceFormat: string;
  targetFormat: string;
  credentials: CredentialsInfo;
  comboName: string | null;
  clientRawRequest: { endpoint?: string } | null;
  tlsFingerprintUsed?: boolean;
}

export function safeLogEvents({
  result,
  proxyInfo,
  proxyLatency,
  provider,
  model,
  sourceFormat,
  targetFormat,
  credentials,
  comboName,
  clientRawRequest,
  tlsFingerprintUsed = false,
}: SafeLogEventsParams) {
  try {
    logProxyEvent({
      status: result.success ? "success"
        : result.status === 408 || result.status === 504
          ? "timeout"
          : "error",
      proxy: proxyInfo?.proxy || null,
      level: proxyInfo?.level || "direct",
      levelId: proxyInfo?.levelId || null,
      provider,
      targetUrl: `${provider}/${model}`,
      latencyMs: proxyLatency,
      error: result.success ? null : result.error || null,
      connectionId: credentials.connectionId,
      comboId: comboName || null,
      account: credentials.connectionId?.slice(0, 8) || null,
      tlsFingerprint: tlsFingerprintUsed,
    });
  } catch (error: unknown) {log.warn("CHAT", "Failed to record proxy event", { error: errorMessage(error), provider, model });
  }

  try {
    logTranslationEvent({
      provider,
      model,
      sourceFormat,
      targetFormat,
      status: result.success ? "success" : "error",
      statusCode: result.success ? 200 : result.status || 500,
      latency: proxyLatency,
      endpoint: clientRawRequest?.endpoint || "/v1/chat/completions",
      connectionId: credentials.connectionId || null,
      comboName: comboName || null,
    });
  } catch (error: unknown) {log.warn("CHAT", "Failed to record translation event", { error: errorMessage(error), provider, model });
  }
}

export function withSessionHeader(response: Response, sessionId: string | null): Response {
  return withZavorthSessionHeader(response, sessionId);
}
