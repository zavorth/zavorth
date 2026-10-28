/**
 * TwilioEnvironmentConfig — the Twilio channel's configuration seam.
 *
 * The plugin reads its own environment variables (validated at the
 * boundary) instead of growing the shared config singleton: a channel
 * plugin owns its configuration surface (the same law the a2a and x
 * packages follow in code, applied to configuration).
 *
 * Variables:
 *   TWILIO_ACCOUNT_SID               — Twilio account SID (required)
 *   TWILIO_AUTH_TOKEN                — Twilio auth token, signs webhook
 *                                       requests and validates them (required)
 *   TWILIO_PHONE_NUMBER              — the inbound number this agent answers
 *                                       (required)
 *   TWILIO_MEDIA_STREAM_PUBLIC_HOST  — public host:port for the wss media
 *                                       stream URL (optional; derived from
 *                                       the answer webhook URL when absent)
 *   TWILIO_GRACE_PERIOD_MS           — grace window before a dropped stream
 *                                       finalizes the call session
 *                                       (optional; default 30000, max 300000)
 */

export const TWILIO_MEDIA_STREAM_PATH = '/channels/twilio/media';

export const TWILIO_DEFAULT_GRACE_PERIOD_MS = 30_000;

export const TWILIO_MAX_GRACE_PERIOD_MS = 300_000;

export interface TwilioEnvironmentConfig {
  accountSid: string;
  authToken: string;
  phoneNumber: string;
  /** Public host[:port] for the media stream URL, or null to derive per request. */
  mediaStreamPublicHost: string | null;
  /** Grace window before a dropped stream finalizes the call session. */
  gracePeriodMs: number;
}

/**
 * Read and validate the Twilio environment. Returns null when any required
 * variable is missing — the honest "not configured in this runtime" signal
 * the repair policy and readiness probe both speak.
 */
export function readTwilioEnvironment(env: NodeJS.ProcessEnv = process.env): TwilioEnvironmentConfig | null {
  const accountSid = String(env.TWILIO_ACCOUNT_SID ?? '').trim();
  const authToken = String(env.TWILIO_AUTH_TOKEN ?? '').trim();
  const phoneNumber = String(env.TWILIO_PHONE_NUMBER ?? '').trim();
  if (!accountSid || !authToken || !phoneNumber) {
    return null;
  }
  return {
    accountSid,
    authToken,
    phoneNumber,
    mediaStreamPublicHost: String(env.TWILIO_MEDIA_STREAM_PUBLIC_HOST ?? '').trim() || null,
    gracePeriodMs: readTwilioGracePeriodMs(env),
  };
}

/**
 * Resolve the stream-drop grace window. Independent of configured-ness so
 * session wiring can always read it; invalid or negative values fall back
 * to the default (0 finalizes immediately).
 */
export function readTwilioGracePeriodMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = String(env.TWILIO_GRACE_PERIOD_MS ?? '').trim();
  if (!raw) {
    return TWILIO_DEFAULT_GRACE_PERIOD_MS;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return TWILIO_DEFAULT_GRACE_PERIOD_MS;
  }
  return Math.min(TWILIO_MAX_GRACE_PERIOD_MS, Math.floor(parsed));
}

/**
 * Resolve the wss URL TwiML hands to Twilio: the configured public host
 * when present, otherwise the host of the answer webhook URL Twilio just
 * called (the transport passes the exact external URL it validated the
 * signature against).
 */
export function resolveTwilioMediaStreamUrl(config: TwilioEnvironmentConfig, requestUrl: string): string {
  const host = config.mediaStreamPublicHost ?? new URL(requestUrl).host;
  return `wss://${host}${TWILIO_MEDIA_STREAM_PATH}`;
}
