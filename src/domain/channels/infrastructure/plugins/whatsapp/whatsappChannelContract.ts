/**
 * Canonical WhatsApp channel contract.
 *
 * Single source of truth for the channel's env keys, provider modes, and
 * default session directory. The capability descriptor, surface descriptor,
 * setup guidance, and bin hints derive their key lists from this module; the
 * platform-whatsapp plugin honors the same canonical keys first. Legacy
 * plugin-era aliases (WHATSAPP_MODE, WHATSAPP_SESSION_PATH, WHATSAPP_TOKEN
 * family) are honored on read only and never written by setup surfaces.
 */

import path from 'node:path';

export const WHATSAPP_CHANNEL_ID = 'whatsapp';

/** Provider modes selected through WHATSAPP_PROVIDER. */
export const WHATSAPP_PROVIDER_MODES = ['cloud-api', 'baileys', 'local'] as const;
export type WhatsAppProviderMode = (typeof WHATSAPP_PROVIDER_MODES)[number];

/** Canonical env keys every surface agrees on. */
export const WHATSAPP_ENV_KEYS = {
  enabled: 'WHATSAPP_ENABLED',
  provider: 'WHATSAPP_PROVIDER',
  botToken: 'WHATSAPP_BOT_TOKEN',
  phoneNumberId: 'WHATSAPP_PHONE_NUMBER_ID',
  accessToken: 'WHATSAPP_ACCESS_TOKEN',
  webhookVerifyToken: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
  cloudApiVersion: 'WHATSAPP_CLOUD_API_VERSION',
  appSecret: 'WHATSAPP_APP_SECRET',
  allowedChatIds: 'WHATSAPP_ALLOWED_CHAT_IDS',
  sessionDir: 'WHATSAPP_SESSION_DIR',
  outboxDir: 'WHATSAPP_OUTBOX_DIR',
  statusFile: 'WHATSAPP_STATUS_FILE',
} as const;

/** Bridge transport keys (supervised bridge sidecar), read-only like the rest. */
export const WHATSAPP_BRIDGE_ENV_KEYS = {
  bridgeUrl: 'WHATSAPP_BRIDGE_URL',
  webhookUrl: 'WHATSAPP_WEBHOOK_URL',
  apiKey: 'WHATSAPP_API_KEY',
} as const;

/** Legacy aliases from the plugin era; honored on read, never written. */
export const WHATSAPP_LEGACY_ENV_ALIASES = {
  mode: 'WHATSAPP_MODE',
  sessionPath: 'WHATSAPP_SESSION_PATH',
  token: 'WHATSAPP_TOKEN',
  cloudToken: 'WHATSAPP_CLOUD_TOKEN',
  metaToken: 'META_WHATSAPP_TOKEN',
} as const;

/** Canonical flat key list for capability descriptors and env hints. */
export const WHATSAPP_ENV_KEY_LIST: readonly string[] = Object.values(WHATSAPP_ENV_KEYS);

type EnvRecord = Record<string, string | undefined>;

function readEnv(env: EnvRecord | NodeJS.ProcessEnv | undefined): EnvRecord {
  return (env || process.env) as EnvRecord;
}

function trimmed(value: unknown): string {
  return String(value == null ? '' : value).trim();
}

/**
 * Resolve the provider mode. The legacy WHATSAPP_MODE=cloud_api selector maps
 * to the canonical 'cloud-api' mode; every other legacy value falls through
 * to the caller's default (the plugin era treated anything non-cloud as the
 * Baileys default).
 */
export function resolveWhatsAppProviderMode(
  env: EnvRecord | NodeJS.ProcessEnv = process.env,
): WhatsAppProviderMode | null {
  const record = readEnv(env);
  const provider = trimmed(record[WHATSAPP_ENV_KEYS.provider]).toLowerCase();
  if ((WHATSAPP_PROVIDER_MODES as readonly string[]).includes(provider)) {
    return provider as WhatsAppProviderMode;
  }
  if (trimmed(record[WHATSAPP_LEGACY_ENV_ALIASES.mode]).toLowerCase() === 'cloud_api') {
    return 'cloud-api';
  }
  return null;
}

export function isWhatsAppCloudApiMode(
  env: EnvRecord | NodeJS.ProcessEnv = process.env,
): boolean {
  return resolveWhatsAppProviderMode(env) === 'cloud-api';
}

/**
 * Session directory precedence: WHATSAPP_SESSION_DIR, then the legacy
 * WHATSAPP_SESSION_PATH, then the single canonical default
 * `data/whatsapp-session` under the project root.
 */
export function resolveWhatsAppSessionDir(
  env: EnvRecord | NodeJS.ProcessEnv = process.env,
  projectRoot: string = process.cwd(),
): string {
  const record = readEnv(env);
  const canonical = trimmed(record[WHATSAPP_ENV_KEYS.sessionDir]);
  if (canonical) return path.resolve(canonical);
  const legacy = trimmed(record[WHATSAPP_LEGACY_ENV_ALIASES.sessionPath]);
  if (legacy) return path.resolve(legacy);
  return path.resolve(projectRoot, 'data', 'whatsapp-session');
}

/** Access token precedence: canonical key first, then the legacy alias family. */
export function resolveWhatsAppAccessToken(
  env: EnvRecord | NodeJS.ProcessEnv = process.env,
): string {
  const record = readEnv(env);
  return trimmed(
    record[WHATSAPP_ENV_KEYS.accessToken]
      || record[WHATSAPP_LEGACY_ENV_ALIASES.token]
      || record[WHATSAPP_LEGACY_ENV_ALIASES.cloudToken]
      || record[WHATSAPP_LEGACY_ENV_ALIASES.metaToken],
  );
}

/** Whether a session directory is explicitly configured (any alias). */
export function isWhatsAppSessionConfigured(
  env: EnvRecord | NodeJS.ProcessEnv = process.env,
): boolean {
  const record = readEnv(env);
  return Boolean(
    trimmed(record[WHATSAPP_ENV_KEYS.sessionDir])
      || trimmed(record[WHATSAPP_LEGACY_ENV_ALIASES.sessionPath]),
  );
}

export type WhatsAppReadiness = {
  ready: boolean;
  mode: 'live' | 'degraded' | 'unavailable';
  reason: string;
};

/**
 * Consolidated readiness across every supported mode: Cloud API (provider
 * credentials), Baileys (session directory), or the supervised bridge. This
 * is the only readiness rule the WhatsApp surface descriptors consult.
 */
export function describeWhatsAppReadiness(
  env: EnvRecord | NodeJS.ProcessEnv = process.env,
): WhatsAppReadiness {
  const record = readEnv(env);
  const provider = resolveWhatsAppProviderMode(record);
  const token = resolveWhatsAppAccessToken(record);
  const hasPhoneNumberId = Boolean(trimmed(record[WHATSAPP_ENV_KEYS.phoneNumberId]));
  const hasSession = isWhatsAppSessionConfigured(record);
  const hasBridge = Boolean(
    trimmed(record[WHATSAPP_BRIDGE_ENV_KEYS.bridgeUrl])
      || trimmed(record[WHATSAPP_BRIDGE_ENV_KEYS.webhookUrl])
      || trimmed(record[WHATSAPP_BRIDGE_ENV_KEYS.apiKey]),
  );

  if (provider === 'cloud-api') {
    if (hasPhoneNumberId && token) {
      return {
        ready: true,
        mode: 'live',
        reason: 'WhatsApp Cloud API credentials configured (phone number id and access token).',
      };
    }
    return {
      ready: false,
      mode: 'degraded',
      reason: 'WhatsApp Cloud API selected without WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ACCESS_TOKEN.',
    };
  }

  if (provider === 'baileys') {
    if (hasSession) {
      return {
        ready: true,
        mode: 'live',
        reason: 'WhatsApp Baileys provider configured with a persistent session directory.',
      };
    }
    return {
      ready: false,
      mode: 'degraded',
      reason: 'WhatsApp Baileys selected without WHATSAPP_SESSION_DIR; pairing cannot persist.',
    };
  }

  if (hasBridge) {
    return {
      ready: true,
      mode: 'live',
      reason: 'WhatsApp bridge configured.',
    };
  }

  return {
    ready: false,
    mode: 'unavailable',
    reason:
      'WhatsApp is not configured (set WHATSAPP_PROVIDER with its credentials, or WHATSAPP_BRIDGE_URL for the supervised bridge).',
  };
}
