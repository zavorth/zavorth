import { redactSecretText } from '../SecretRedactionService.js';

/**
 * Canonical DLP token for contained reads. The underlying redactor emits
 * its own token; contained surfaces normalize to exactly `[REDACTED]` so
 * tests, cards and the agent loop share one unambiguous marker.
 */
export const CONTAINED_REDACTED_TOKEN = '[REDACTED]';

/**
 * Contained-read filter (Phase 4 DLP): absorbs the canonical secret
 * redactor (private-key blocks, provider tokens, bearer, hex secrets,
 * assignments, credential URLs) and normalizes every redaction token to
 * `[REDACTED]`. Pure function over text: no LLM, no word lists, no
 * language dependence. Applied to tool results (and errors) delivered
 * while the session is contained, so a contained agent can never leak
 * credentials into the LLM context through a file read.
 */
export function maskContainedText(text: string): string {
  const redacted = redactSecretText(String(text ?? ''));
  return redacted.split('[redacted-secret]').join(CONTAINED_REDACTED_TOKEN);
}

/** True when the payload carries no raw secret the filter would have masked. */
export function isMaskedContainedText(text: string): boolean {
  return !String(text ?? '').includes('[redacted-secret]');
}
