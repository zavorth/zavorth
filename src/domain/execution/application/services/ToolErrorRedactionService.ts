import { redactSecretText } from '../../../security/SecretRedactionService.js';

export const DEFAULT_TOOL_ERROR_MAX_CHARS = 2048;

/**
 * Redacts credentials/secrets using the canonical SecretRedactionService and
 * enforces a bounded character budget for tool error responses.
 */
export function formatBoundedToolError(
  error: unknown,
  maxChars: number = DEFAULT_TOOL_ERROR_MAX_CHARS,
): string {
  const raw = error instanceof Error ? error.message : String(error ?? 'Unknown tool error');
  const redacted = redactSecretText(raw);
  const cap = Math.max(64, Math.floor(maxChars));
  if (redacted.length <= cap) {
    return redacted;
  }
  const suffix = ' ...[truncated]';
  return `${redacted.slice(0, Math.max(0, cap - suffix.length))}${suffix}`;
}
