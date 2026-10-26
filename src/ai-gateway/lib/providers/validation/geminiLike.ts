import { assertProviderValidationTargetAllowed } from "../../domain/security/egressGuard.ts";
import { applyCustomUserAgent } from "../validationHttpSupport.ts";
import { connectionFailed, invalidApiKey, validationFailed, validationSuccess } from "./validationResult.ts";
interface GeminiLikeValidationInput {
  apiKey: string;
  baseUrl: string;
  authType?: string;
  providerSpecificData?: Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export async function validateGeminiLikeProvider({
  apiKey,
  baseUrl,
  authType,
  providerSpecificData = {},
}: GeminiLikeValidationInput) {
  if (!baseUrl) {
    return connectionFailed("Missing base URL");
  }

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (authType === "oauth") {
    headers["Authorization"] = `Bearer ${apiKey}`;
  } else {
    headers["x-goog-api-key"] = apiKey;
  }
  applyCustomUserAgent(headers, providerSpecificData);

  await assertProviderValidationTargetAllowed(baseUrl);
  const response = await fetch(baseUrl, { method: "GET", headers });

  if (response.ok) {
    return validationSuccess();
  }

  if (response.status === 429) {
    return validationSuccess();
  }

  if (response.status === 400 || response.status === 401 || response.status === 403) {
    const isAuthError = (body: unknown) => {
      const error = asRecord(asRecord(body).error);
      const message = typeof error.message === "string" ? error.message.toLowerCase() : "";
      const details = Array.isArray(error.details) ? error.details : [];
      const reason = details.length > 0 ? String(asRecord(details[0]).reason ?? "") : "";
      const status = typeof error.status === "string" ? error.status : "";
      const authPatterns = [
        "api key not valid",
        "api key expired",
        "api key invalid",
        "API_KEY_INVALID",
        "API_KEY_EXPIRED",
        "PERMISSION_DENIED",
        "UNAUTHENTICATED",
      ];
      return authPatterns.some(
        (pattern) => message.includes(pattern.toLowerCase()) || reason === pattern || status === pattern
      );
    };

    try {
      const body = await response.json();
      if (isAuthError(body)) {
        return invalidApiKey();
      }
      if (response.status === 401 || response.status === 403) {
        return invalidApiKey();
      }
    } catch (error: unknown) {if (response.status === 401 || response.status === 403) {
        return invalidApiKey();
      }
      return invalidApiKey();
    }
  }

  return validationFailed(response.status);
}
