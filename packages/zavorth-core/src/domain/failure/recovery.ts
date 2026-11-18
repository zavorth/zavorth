/**
 * Recovery planning and diagnostic resolution for operational failures.
 */

import {
  ERROR_CODE_KEYS,
  type ErrorCardKey,
  type ErrorCodeKey,
  type ErrorRecoveryPlan,
  type ErrorSurface,
  type ErrorSurfaceLayer,
  isApiKeyRejectedSurface,
  isFreeTierSurface,
  isOAuthReauthSurface,
} from './types';

/**
 * Layers where operational remedy involves selecting another provider or modifying credentials.
 */
const SWITCH_PROVIDER_LAYERS: readonly ErrorSurfaceLayer[] = ['auth', 'billing', 'endpoint', 'provider'];

/**
 * Deterministic code-level overrides modifying baseline recovery actions.
 */
const CODE_RECOVERY_OVERRIDES: Partial<Record<ErrorCodeKey, Partial<ErrorRecoveryPlan>>> = {
  SESSION_NOT_OWNED: { retry: false, startNewSession: true },
  content_policy_blocked: { retry: false, editMessage: true },
  context_overflow: { retry: false, compress: true, startNewSession: true },
  payload_too_large: { retry: false, compress: true, startNewSession: true },
  disk_full: { retry: true, openZavorthFolder: true },
  loop_error: { retry: false, startNewSession: true },
  model_not_found: { retry: false, chooseModel: true },
  rate_limit: { retry: true },
  upstream_rate_limit: { retry: true },
  overloaded: { retry: true, switchProvider: true },
  server_error: { retry: true, switchProvider: true },
  timeout: { retry: true },
  stream_drop: { retry: true },
  network_error: { retry: true },
  unknown: { retry: true },
};

/**
 * Resolves the copy lookup identifier for an error surface.
 * Fallbacks to layer when the specific code lacks a dedicated catalog entry.
 */
export function errorCardKey(surface: ErrorSurface | null | undefined): ErrorCardKey {
  if (!surface) {
    return { layer: 'generic' };
  }

  const isKnownCode = (ERROR_CODE_KEYS as readonly string[]).includes(surface.code);
  return isKnownCode ? { code: surface.code as ErrorCodeKey } : { layer: surface.layer };
}

/**
 * Derives the active recovery action flags for an operational failure.
 */
export function errorRecoveryPlan(surface: ErrorSurface | null | undefined): ErrorRecoveryPlan {
  const oauthReauth = isOAuthReauthSurface(surface);
  const apiKeyRejected = isApiKeyRejectedSurface(surface);
  const isFreeTier = isFreeTierSurface(surface);

  // Default retry behavior: retries in-place unless deterministic failure flag is set,
  // or if auth issues can be resolved with renewed credentials.
  const canRetry = !surface || surface.retryable || oauthReauth || apiKeyRejected;

  const basePlan: ErrorRecoveryPlan = {
    chooseModel: false,
    compress: false,
    editMessage: false,
    openZavorthFolder: false,
    retry: isFreeTier ? false : canRetry,
    signInAgain: oauthReauth,
    signInFreeTier: isFreeTier,
    startNewSession: false,
    switchProvider: surface != null && SWITCH_PROVIDER_LAYERS.includes(surface.layer),
    updateApiKey: apiKeyRejected,
  };

  const key = errorCardKey(surface);
  const overrides = 'code' in key ? CODE_RECOVERY_OVERRIDES[key.code] : undefined;

  return {
    ...basePlan,
    ...overrides,
  };
}

export interface ErrorDiagnosticsInput {
  readonly appVersion?: string | undefined;
  readonly errorText: string;
  readonly model?: string | undefined;
  readonly provider?: string | undefined;
  readonly surface?: ErrorSurface | null | undefined;
}

/**
 * Formats a clean diagnostic text dump for troubleshooting and support.
 */
export function formatErrorDiagnostics(input: ErrorDiagnosticsInput): string {
  const provider = input.surface?.provider || input.provider;
  const model = input.surface?.model || input.model;

  const entries: (string | null)[] = [
    '=== Zavorth Error Diagnostic Report ===',
    `Timestamp: ${new Date().toISOString()}`,
    input.surface ? `Stack Layer: ${input.surface.layer}` : null,
    input.surface ? `Classifier Code: ${input.surface.code}` : null,
    input.surface ? `Retryable: ${input.surface.retryable}` : null,
    provider ? `Target Provider: ${provider}` : null,
    model ? `Model Identifier: ${model}` : null,
    input.appVersion ? `Application Version: ${input.appVersion}` : null,
    `Error Message: ${input.errorText}`,
  ];

  return entries.filter((line): line is string => Boolean(line)).join('\n');
}
