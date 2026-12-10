import { getEncoding } from "js-tiktoken";
import { CORS_HEADERS } from "@/shared/utils/cors";
import { v1CountTokensSchema } from "@/shared/validation/schema-api";
import { isValidationFailure, validateBody } from "@/shared/validation/helpers";
import { enforceApiKeyPolicy } from "@/shared/utils/apiKeyPolicy";
import { logger } from '@/shared/utils/logger';/**
 * Handle CORS preflight
 */
export async function OPTIONS() {
  return new Response(null, { headers: CORS_HEADERS });
}

/**
 * POST /v1/messages/count_tokens - Real BPE token count (cl100k_base)
 *
 * Counts with a local tokenizer instead of a chars/4 estimate. Claude models
 * use their own BPE internally; cl100k_base is the closest available local
 * encoding and is exact for OpenAI-family tokenizers.
 */
const encoder = getEncoding("cl100k_base");

function countTextTokens(text: string): number {
  return encoder.encode(text).length;
}

function collectText(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (const part of value) {
      if (typeof part === "string") {
        parts.push(part);
      } else if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
        parts.push((part as { text: string }).text);
      }
    }
    return parts;
  }
  return [];
}
export async function POST(request) {
  const policy = await enforceApiKeyPolicy(request, "messages");
  if (policy.rejection) return policy.rejection;

  let rawBody;
  try {
    rawBody = await request.json();
  } catch (error: unknown) {logger.warn('[route] operation failed', error);
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...CORS_HEADERS },
    });
  }

  const validation = validateBody(v1CountTokensSchema, rawBody);
  if (isValidationFailure(validation)) {
    return new Response(JSON.stringify({ error: validation.error }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...CORS_HEADERS },
    });
  }
  const body = validation.data;

  const texts: string[] = [...collectText(body.system)];
  for (const msg of body.messages || []) {
    texts.push(...collectText(msg.content));
  }
  const inputTokens = texts.reduce((sum, text) => sum + countTextTokens(text), 0);

  return new Response(
    JSON.stringify({
      input_tokens: inputTokens,
    }),
    {
      headers: { "Content-Type": "application/json", ...CORS_HEADERS },
    }
  );
}
