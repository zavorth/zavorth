/**
 * Sanitizes secrets in free-form text before persistence or display.
 *
 * Invariants:
 * - Never log raw secrets in receipts, memory, or metrics.
 * - Preserve key names in `key=value` pairs so operators can rotate specific entries.
 * - Redact only values that look credential-like; short strings stay visible for debugging.
 *
 * The secret formats live in the central redaction service, so a new token
 * format is covered here without touching this module. The marker text is the
 * one this surface has always shown.
 */

import { redactSecretText } from '../../SecretRedactionService.js';

const SANITIZER_MARKER = '[REDACTED_SECRET]';

export function redactSecrets(input: unknown): string {
  return redactSecretText(String(input || ''), SANITIZER_MARKER);
}
