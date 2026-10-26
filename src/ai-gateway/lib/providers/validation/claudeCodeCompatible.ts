import {
  buildClaudeCodeCompatibleHeaders,
  buildClaudeCodeCompatibleValidationPayload,
  CLAUDE_CODE_COMPATIBLE_DEFAULT_CHAT_PATH,
  CLAUDE_CODE_COMPATIBLE_DEFAULT_MODELS_PATH,
  joinClaudeCodeCompatibleUrl,
} from "@zavorth/ai-gateway/open-sse/services/claudeCodeCompatible.ts";
import { assertProviderValidationTargetAllowed } from "../../domain/security/egressGuard.ts";
import { normalizeClaudeCodeCompatibleBaseUrl } from "./validationFamilies.ts";

import { applyCustomUserAgent } from "../validationHttpSupport.ts";
import {
  connectionFailed,
  invalidApiKey,
} from "./validationResult.ts";

import { logger } from '@/shared/utils/logger';
import { asErrorLike } from '../../../../utils/errorLike.js';
interface ClaudeCodeCompatibleValidationInput {
  apiKey: string;
  providerSpecificData?: Record<string, unknown>;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}

export async function validateClaudeCodeCompatibleProvider({
  apiKey,
  providerSpecificData = {},
}: ClaudeCodeCompatibleValidationInput) {
  const baseUrl = normalizeClaudeCodeCompatibleBaseUrl(str(providerSpecificData.baseUrl));
  if (!baseUrl) {
    return connectionFailed("No base URL configured for CC Compatible provider");
  }

  const modelsPath = str(providerSpecificData.modelsPath, CLAUDE_CODE_COMPATIBLE_DEFAULT_MODELS_PATH);
  const chatPath = str(providerSpecificData.chatPath, CLAUDE_CODE_COMPATIBLE_DEFAULT_CHAT_PATH);
  const defaultHeaders = applyCustomUserAgent(
    buildClaudeCodeCompatibleHeaders(apiKey, false),
    providerSpecificData
  );

  try {
    const modelsUrl = joinClaudeCodeCompatibleUrl(baseUrl, modelsPath);
    await assertProviderValidationTargetAllowed(modelsUrl);
    const modelsRes = await fetch(modelsUrl, {
      method: "GET",
      headers: defaultHeaders,
    });

    if (modelsRes.ok) {
      return { valid: true, error: null, method: "models_endpoint" };
    }

    if (modelsRes.status === 401 || modelsRes.status === 403) {
      return invalidApiKey();
    }
  } catch (error: unknown) {// Fall through to bridge request validation.
      logger.warn('[claude Code Compatible] network request failed', error);
    }

  const payload = buildClaudeCodeCompatibleValidationPayload(
    str(providerSpecificData.validationModelId, "claude-sonnet-4-6")
  );
  const sessionId = JSON.parse(payload.metadata.user_id).session_id;

  try {
    const messagesUrl = joinClaudeCodeCompatibleUrl(baseUrl, chatPath);
    await assertProviderValidationTargetAllowed(messagesUrl);
    const messagesRes = await fetch(messagesUrl, {
      method: "POST",
      headers: applyCustomUserAgent(
        buildClaudeCodeCompatibleHeaders(apiKey, true, sessionId),
        providerSpecificData
      ),
      body: JSON.stringify(payload),
    });

    if (messagesRes.status === 401 || messagesRes.status === 403) {
      return invalidApiKey();
    }

    if (messagesRes.status === 429) {
      return {
        valid: true,
        error: null,
        method: "cc_bridge_request",
        warning: "Rate limited, but credentials are valid",
      };
    }

    if (messagesRes.status >= 400 && messagesRes.status < 500) {
      return {
        valid: true,
        error: null,
        method: "cc_bridge_request",
        warning: "Bridge request reached upstream, but the model or payload was rejected",
      };
    }

    return {
      valid: messagesRes.ok,
      error: messagesRes.ok ? null : `Validation failed: ${messagesRes.status}`,
      method: "cc_bridge_request",
    };
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[claude Code Compatible] load operation failed', error);
    return connectionFailed(err.message || "Connection failed");
  }
}
