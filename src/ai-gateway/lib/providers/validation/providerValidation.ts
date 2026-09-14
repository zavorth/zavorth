import { getRegistryEntry } from "@zavorth/ai-gateway/open-sse/config/providerRegistry.ts";
import { validateSpecialtyProvider } from "../validationSpecialtyProviders.ts";
import { isAnthropicCompatibleProvider, isClaudeCodeCompatibleProvider, isOpenAICompatibleProvider } from "@/shared/constants/providers";
import { validateAnthropicLikeProvider } from "./anthropicLike.ts";
import { validateClaudeCodeCompatibleProvider } from "./claudeCodeCompatible.ts";
import { GEMINI_LIKE_FORMATS, OPENAI_LIKE_FORMATS, resolveBaseUrl } from "./validationFamilies.ts";
import { validateGeminiLikeProvider } from "./geminiLike.ts";
import { validateOpenAILikeProvider } from "./openaiLike.ts";
import { validateRegisteredOpenAILikeProvider } from "./registeredOpenaiLike.ts";
import { normalizeBaseUrl } from "../validationHttpSupport.ts";
import { validationFailure } from "./validationResult.ts";
import type { ProviderValidationResult } from "./validationResult.ts";
import { logger } from '@/shared/utils/logger';
import { asErrorLike } from '../../../../utils/errorLike.js';

export { validateClaudeCodeCompatibleProvider };

interface ProviderValidationInput {
  provider: string;
  apiKey: string;
  providerSpecificData?: Record<string, unknown>;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}

function optionalStr(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

export async function validateProviderApiKey({
  provider,
  apiKey,
  providerSpecificData = {},
}: ProviderValidationInput): Promise<ProviderValidationResult> {
  if (!provider || !apiKey) {
    return { valid: false, error: "Provider and API key required", unsupported: false };
  }

  if (isOpenAICompatibleProvider(provider)) {
    try {
      const genericOpenAIProviderData = { ...providerSpecificData };
      delete genericOpenAIProviderData.chatPath;
      delete genericOpenAIProviderData.modelsUrl;

      return await validateOpenAILikeProvider({
        provider,
        apiKey,
        baseUrl: normalizeBaseUrl(str(providerSpecificData.baseUrl)),
        providerSpecificData: genericOpenAIProviderData,
        modelId: str(providerSpecificData.validationModelId, process.env.ZAVORTH_VALIDATION_MODEL || "test"),
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[provider Validation] delete operation failed', error);
    return { valid: false, error: err.message || "Validation failed", unsupported: false };
  }
  }

  if (isAnthropicCompatibleProvider(provider)) {
    try {
      if (isClaudeCodeCompatibleProvider(provider)) {
        return await validateClaudeCodeCompatibleProvider({ apiKey, providerSpecificData });
      }

      return await validateAnthropicLikeProvider({
        apiKey,
        baseUrl: normalizeBaseUrl(str(providerSpecificData.baseUrl)),
        modelId: str(providerSpecificData.validationModelId, "claude-3-5-sonnet-20241022"),
        modelsPath: optionalStr(providerSpecificData.modelsPath),
        chatPath: optionalStr(providerSpecificData.chatPath),
        providerSpecificData,
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[provider Validation] validation failed', error);
    return { valid: false, error: err.message || "Validation failed", unsupported: false };
  }
  }

  const specialtyResult = await validateSpecialtyProvider({ provider, apiKey, providerSpecificData });
  if (specialtyResult) {
    return specialtyResult;
  }

  const entry = getRegistryEntry(provider);
  if (!entry) {
    return { valid: false, error: "Provider validation not supported", unsupported: true };
  }

  const modelId = entry.models?.[0]?.id || null;
  const validationEntry = entry.testKeyBaseUrl ? { ...entry, baseUrl: entry.testKeyBaseUrl } : entry;
  const baseUrl = resolveBaseUrl(validationEntry, providerSpecificData);

  try {
    if (OPENAI_LIKE_FORMATS.has(entry.format)) {
      return await validateRegisteredOpenAILikeProvider({
        _provider: provider,
        apiKey,
        baseUrl,
        providerSpecificData,
        _modelId: optionalStr(modelId),
        modelsUrl: optionalStr(entry.modelsUrl),
      });
    }

    if (entry.format === "claude") {
      const requestBaseUrl = `${baseUrl}${str(entry.urlSuffix)}`;
      const requestHeaders: Record<string, string> = {
        ...((entry.headers as Record<string, string> | undefined) ?? {}),
      };

      if (str(entry.authHeader).toLowerCase() === "x-api-key") {
        requestHeaders["x-api-key"] = apiKey;
      } else {
        requestHeaders["Authorization"] = `Bearer ${apiKey}`;
      }

      return await validateAnthropicLikeProvider({
        apiKey,
        baseUrl: requestBaseUrl,
        modelId: optionalStr(modelId),
        headers: requestHeaders,
        modelsPath: optionalStr(providerSpecificData.modelsPath),
        chatPath: optionalStr(providerSpecificData.chatPath),
        providerSpecificData,
      });
    }

    if (GEMINI_LIKE_FORMATS.has(entry.format)) {
      return await validateGeminiLikeProvider({
        apiKey,
        baseUrl,
        providerSpecificData,
        authType: optionalStr(entry.authType),
      });
    }

    return { valid: false, error: "Provider validation not supported", unsupported: true };
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[provider Validation] validation failed', error);
    return validationFailure(err.message || "Validation failed", { unsupported: false });
  }
}
