/**
 * Structured failure domain contracts and descriptors.
 *
 * Defines the stack layers and classifier codes that characterize
 * operational failures, enabling typed recovery workflows and diagnostic copy.
 */

export const ERROR_SURFACE_LAYERS = [
  'provider',
  'endpoint',
  'streaming',
  'auth',
  'billing',
  'gateway',
  'runtime',
  'disk',
] as const;

export type ErrorSurfaceLayer = (typeof ERROR_SURFACE_LAYERS)[number];

export const ERROR_CODE_KEYS = [
  'auth',
  'auth_permanent',
  'billing',
  'rate_limit',
  'upstream_rate_limit',
  'overloaded',
  'server_error',
  'timeout',
  'stream_drop',
  'ssl_cert_verification',
  'context_overflow',
  'payload_too_large',
  'model_not_found',
  'provider_policy_blocked',
  'content_policy_blocked',
  'format_error',
  'truncated',
  'invalid_response',
  'empty_response',
  'loop_error',
  'SESSION_NOT_OWNED',
  'disk_full',
  'free_tier_disabled',
  'free_tier_rate_limited',
  'free_tier_at_capacity',
  'free_tier_model_not_free',
  'free_tier_route',
  'free_tier_outage',
  'free_tier_refused',
  'network_error',
  'unknown',
] as const;

export type ErrorCodeKey = (typeof ERROR_CODE_KEYS)[number];

export interface ErrorSurface {
  readonly layer: ErrorSurfaceLayer;
  readonly code: string;
  readonly retryable: boolean;
  readonly provider?: string | undefined;
  readonly model?: string | undefined;
  readonly authKind?: 'api_key' | 'oauth' | undefined;
  readonly providerLabel?: string | undefined;
  readonly apiKeyEnv?: string | undefined;
  readonly message?: string | undefined;
}

export type ErrorCardKey =
  | { readonly code: ErrorCodeKey }
  | { readonly layer: 'generic' | ErrorSurfaceLayer };

export interface ErrorRecoveryPlan {
  readonly retry: boolean;
  readonly chooseModel: boolean;
  readonly compress: boolean;
  readonly startNewSession: boolean;
  readonly editMessage: boolean;
  readonly openZavorthFolder: boolean;
  readonly updateApiKey: boolean;
  readonly signInAgain: boolean;
  readonly signInFreeTier: boolean;
  readonly switchProvider: boolean;
}

/**
 * Checks whether the surface represents a Zavorth free-tier service refusal.
 */
export function isFreeTierSurface(surface: ErrorSurface | null | undefined): boolean {
  return typeof surface?.code === 'string' && surface.code.startsWith('free_tier_');
}

/**
 * Checks whether the failure stems from an expired or revoked OAuth grant.
 */
export function isOAuthReauthSurface(
  surface: ErrorSurface | null | undefined
): surface is ErrorSurface & { readonly authKind: 'oauth'; readonly provider: string } {
  return surface?.layer === 'auth' && surface.authKind === 'oauth' && Boolean(surface.provider);
}

/**
 * Checks whether the failure stems from a rejected API key.
 */
export function isApiKeyRejectedSurface(
  surface: ErrorSurface | null | undefined
): surface is ErrorSurface & { readonly authKind: 'api_key' } {
  return surface?.layer === 'auth' && surface.authKind === 'api_key';
}

/**
 * Validates and normalizes unknown runtime or wire payload into an ErrorSurface descriptor.
 * Returns null if the value is malformed or lacks a recognized error layer.
 */
export function parseErrorSurface(value: unknown): ErrorSurface | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const raw = value as Record<string, unknown>;
  const layerStr = typeof raw['layer'] === 'string' ? raw['layer'] : null;

  if (!layerStr || !(ERROR_SURFACE_LAYERS as readonly string[]).includes(layerStr)) {
    return null;
  }

  const layer = layerStr as ErrorSurfaceLayer;
  const rawCode = raw['code'];
  const code = typeof rawCode === 'string' && rawCode.trim().length > 0 ? rawCode.trim() : 'unknown';
  const retryable = raw['retryable'] !== false;

  const provider = typeof raw['provider'] === 'string' && raw['provider'].trim() ? raw['provider'].trim() : undefined;
  const model = typeof raw['model'] === 'string' && raw['model'].trim() ? raw['model'].trim() : undefined;

  const authKindRaw = raw['authKind'] ?? raw['auth_kind'];
  const authKind: 'api_key' | 'oauth' | undefined =
    authKindRaw === 'api_key' || authKindRaw === 'oauth' ? authKindRaw : undefined;

  const providerLabelRaw = raw['providerLabel'] ?? raw['provider_label'];
  const providerLabel =
    typeof providerLabelRaw === 'string' && providerLabelRaw.trim() ? providerLabelRaw.trim() : undefined;

  const apiKeyEnvRaw = raw['apiKeyEnv'] ?? raw['api_key_env'];
  const apiKeyEnv = typeof apiKeyEnvRaw === 'string' && apiKeyEnvRaw.trim() ? apiKeyEnvRaw.trim() : undefined;

  const messageRaw = raw['message'];
  const message = typeof messageRaw === 'string' && messageRaw.trim() ? messageRaw.trim() : undefined;

  return {
    layer,
    code,
    retryable,
    ...(provider !== undefined ? { provider } : {}),
    ...(model !== undefined ? { model } : {}),
    ...(authKind !== undefined ? { authKind } : {}),
    ...(providerLabel !== undefined ? { providerLabel } : {}),
    ...(apiKeyEnv !== undefined ? { apiKeyEnv } : {}),
    ...(message !== undefined ? { message } : {}),
  };
}
