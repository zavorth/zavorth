/**
 * X-Twilio-Signature validation — Twilio's documented request signing,
 * implemented in-package (the zero-SDK discipline: like the x channel's
 * OAuth 1.0a HMAC and a2a's JSON-RPC, no vendor SDK).
 *
 * Algorithm (Twilio docs): concatenate the full request URL with every POST
 * parameter sorted by name as `name` + raw value, HMAC-SHA1 with the auth
 * token, base64, and compare against the X-Twilio-Signature header in
 * constant time.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Constant-time string equality — no auth oracles. A length mismatch leaks
 * only the public base64 length, never the digest.
 */
export function constantTimeStringsEqual(presented: string, expected: string): boolean {
  const presentedBytes = Buffer.from(presented, 'utf8');
  const expectedBytes = Buffer.from(expected, 'utf8');
  if (presentedBytes.length !== expectedBytes.length) {
    return false;
  }
  return timingSafeEqual(presentedBytes, expectedBytes);
}

/**
 * Compute the expected X-Twilio-Signature for a request. Params are the
 * form-decoded POST parameters (single value per name — the shape Twilio
 * posts); the URL is the exact external URL Twilio called (scheme + host +
 * path + query), reconstructed by the transport in front of this gateway.
 */
export function computeTwilioSignature(
  authToken: string,
  requestUrl: string,
  params: Record<string, string>,
): string {
  const canonical = Object.keys(params)
    .sort()
    .reduce((payload, key) => payload + key + params[key], requestUrl);
  return createHmac('sha1', authToken).update(canonical, 'utf8').digest('base64');
}

/** Validate a presented X-Twilio-Signature header against the expected HMAC. */
export function validateTwilioSignature(input: {
  authToken: string;
  requestUrl: string;
  params: Record<string, string>;
  signature: string | null | undefined;
}): boolean {
  const presented = String(input.signature ?? '').trim();
  if (!presented) {
    return false;
  }
  const expected = computeTwilioSignature(input.authToken, input.requestUrl, input.params);
  return constantTimeStringsEqual(presented, expected);
}
