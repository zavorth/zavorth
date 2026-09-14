import { isOpenAICompatibleProvider } from "@/shared/constants/providers";
import {
  stripAnthropicMessagesSuffix,
  stripClaudeCodeCompatibleEndpointSuffix,
} from "@zavorth/ai-gateway/open-sse/services/claudeCodeCompatible.ts";
import { normalizeBaseUrl } from "../validationHttpSupport.ts";

export const OPENAI_LIKE_FORMATS = new Set(["openai", "openai-responses"]);
export const GEMINI_LIKE_FORMATS = new Set(["gemini", "gemini-cli"]);

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function str(value: unknown): string {
  return typeof value === "string" && value.trim().length > 0 ? value : "";
}

export function normalizeAnthropicBaseUrl(baseUrl: string) {
  return stripAnthropicMessagesSuffix(baseUrl || "");
}

export function normalizeClaudeCodeCompatibleBaseUrl(baseUrl: string) {
  return stripClaudeCodeCompatibleEndpointSuffix(baseUrl || "");
}

export function resolveBaseUrl(entry: unknown, providerSpecificData: unknown = {}) {
  const data = asRecord(providerSpecificData);
  const entryRecord = asRecord(entry);
  const baseUrl = str(data.baseUrl) || str(entryRecord.baseUrl);
  return baseUrl ? normalizeBaseUrl(baseUrl) : "";
}

export function resolveChatUrl(
  provider: string,
  baseUrl: string,
  providerSpecificData: unknown = {}
) {
  const data = asRecord(providerSpecificData);
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return "";

  if (isOpenAICompatibleProvider(provider)) {
    const chatPath = str(data.chatPath);
    if (chatPath) {
      return `${normalized}${chatPath}`;
    }
    if (data.apiType === "responses") {
      return `${normalized}/responses`;
    }
    return `${normalized}/chat/completions`;
  }

  if (
    normalized.endsWith("/chat/completions") ||
    normalized.endsWith("/responses") ||
    normalized.endsWith("/chat")
  ) {
    return normalized;
  }

  if (normalized.endsWith("/v1")) {
    return `${normalized}/chat/completions`;
  }

  return normalized;
}
