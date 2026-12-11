import { parseErrorSurface, type ErrorSurface } from '@zavorth/core';
import { rendererLogger } from '../logging/rendererLogger.js';

export interface InferErrorSurfaceInput {
  readonly errorText?: string | null;
  readonly rawSurface?: unknown;
  readonly provider?: string | null;
  readonly model?: string | null;
}

/**
 * Resolves a structured `@zavorth/core` ErrorSurface from either an explicit
 * wire payload (`rawSurface`) or standard HTTP/provider protocol signals inside `errorText`.
 */
export function inferErrorSurface(input: InferErrorSurfaceInput): ErrorSurface {
  const parsed = parseErrorSurface(input.rawSurface);
  if (parsed) {
    return parsed;
  }

  const rawText = (input.errorText ?? '').trim();
  const normalized = rawText.toLowerCase();
  const provider = input.provider?.trim() || undefined;
  const model = input.model?.trim() || undefined;

  // Attempt to extract embedded JSON surface if serialized inside an error string
  const jsonStart = rawText.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const candidate = JSON.parse(rawText.slice(jsonStart)) as unknown;
      const nested = parseErrorSurface(candidate);
      if (nested) return nested;
    } catch (error) { rendererLogger.debug('Not valid JSON; continue protocol signal inference', error); }
  }

  if (normalized.includes('free_tier_')) {
    const match = rawText.match(/free_tier_[a-z_]+/i);
    return {
      layer: 'provider',
      code: match?.[0]?.toLowerCase() ?? 'free_tier_refused',
      retryable: true,
      provider,
      model,
      message: rawText || undefined,
    };
  }

  if (normalized.includes('oauth') && (normalized.includes('expired') || normalized.includes('revoked') || normalized.includes('401'))) {
    return {
      layer: 'auth',
      code: 'auth',
      authKind: 'oauth',
      retryable: true,
      provider: provider ?? 'oauth',
      model,
    };
  }

  if (
    normalized.includes('invalid_api_key') ||
    normalized.includes('api key') ||
    normalized.includes('401') ||
    normalized.includes('unauthorized') ||
    normalized.includes('authentication_error')
  ) {
    return {
      layer: 'auth',
      code: 'auth',
      authKind: 'api_key',
      retryable: true,
      provider,
      model,
    };
  }

  if (
    normalized.includes('insufficient_quota') ||
    normalized.includes('billing') ||
    normalized.includes('payment required') ||
    normalized.includes('402')
  ) {
    return {
      layer: 'billing',
      code: 'billing',
      retryable: false,
      provider,
      model,
    };
  }

  if (
    normalized.includes('permission_denied') ||
    normalized.includes('permission denied') ||
    normalized.includes('403') ||
    normalized.includes('forbidden')
  ) {
    return {
      layer: 'provider',
      code: 'provider_policy_blocked',
      retryable: false,
      provider,
      model,
    };
  }

  if (
    normalized.includes('429') ||
    normalized.includes('rate_limit') ||
    normalized.includes('rate limit') ||
    normalized.includes('too many requests') ||
    normalized.includes('resource_exhausted') ||
    normalized.includes('resource exhausted') ||
    normalized.includes('quota exceeded') ||
    normalized.includes('quota_exceeded')
  ) {
    return {
      layer: 'provider',
      code: 'rate_limit',
      retryable: true,
      provider,
      model,
    };
  }

  if (
    normalized.includes('context_length_exceeded') ||
    normalized.includes('context overflow') ||
    normalized.includes('maximum context length') ||
    normalized.includes('token limit')
  ) {
    return {
      layer: 'provider',
      code: 'context_overflow',
      retryable: false,
      provider,
      model,
    };
  }

  if (normalized.includes('413') || normalized.includes('payload too large')) {
    return {
      layer: 'provider',
      code: 'payload_too_large',
      retryable: false,
      provider,
      model,
    };
  }

  if (
    normalized.includes('invalid_argument') ||
    normalized.includes('invalid argument') ||
    normalized.includes('400') ||
    normalized.includes('bad request')
  ) {
    return {
      layer: 'provider',
      code: 'format_error',
      retryable: false,
      provider,
      model,
    };
  }

  if (normalized.includes('model_not_found') || (normalized.includes('model') && normalized.includes('not found'))) {
    return {
      layer: 'provider',
      code: 'model_not_found',
      retryable: false,
      provider,
      model,
    };
  }

  if (normalized.includes('content_policy') || normalized.includes('safety') || normalized.includes('content_filter')) {
    return {
      layer: 'provider',
      code: 'content_policy_blocked',
      retryable: false,
      provider,
      model,
    };
  }

  if (normalized.includes('enospc') || normalized.includes('no space left') || normalized.includes('disk full')) {
    return {
      layer: 'disk',
      code: 'disk_full',
      retryable: true,
      provider,
      model,
    };
  }

  if (normalized.includes('ssl') || normalized.includes('cert_') || normalized.includes('certificate')) {
    return {
      layer: 'endpoint',
      code: 'ssl_cert_verification',
      retryable: false,
      provider,
      model,
    };
  }

  if (normalized.includes('timeout') || normalized.includes('timed out') || normalized.includes('etimedout')) {
    return {
      layer: 'streaming',
      code: 'timeout',
      retryable: true,
      provider,
      model,
    };
  }

  if (
    normalized.includes('econnrefused') ||
    normalized.includes('gateway') ||
    normalized.includes('websocket') ||
    normalized.includes('network') ||
    normalized.includes('fetch failed')
  ) {
    return {
      layer: 'gateway',
      code: 'network_error',
      retryable: true,
      provider,
      model,
    };
  }

  return {
    layer: 'runtime',
    code: 'unknown',
    retryable: true,
    provider,
    model,
    message: rawText || undefined,
  };
}

/**
 * Clean, user-facing copy for an inferred surface, mirroring the existing
 * `error.code.*` / `error.layer.*` catalog bodies in `@zavorth/ui`.
 * Never returns the raw technical `surface.message` — technical detail
 * belongs in structured/diagnostic fields only, never in bubble content.
 */
export function userFacingErrorMessage(surface: ErrorSurface): string {
  if (surface.layer === 'auth' && surface.authKind === 'oauth') {
    return 'Your sign-in has expired or was revoked. Sign in again to continue.';
  }
  if (surface.layer === 'auth' && surface.authKind === 'api_key') {
    return 'The saved API key is invalid or was revoked. Update it in Settings, then retry.';
  }

  switch (surface.code) {
    case 'auth':
      return 'The credentials saved were not accepted. Fix them or switch provider, then send again.';
    case 'auth_permanent':
      return 'The provider permanently rejected the credentials. Update credentials or switch provider.';
    case 'billing':
      return 'Your account has no credits left. Top up or switch provider, then send again.';
    case 'rate_limit':
      return 'The service is limiting requests right now. Wait a minute, then retry.';
    case 'upstream_rate_limit':
      return 'The upstream provider is limiting requests right now. Wait a moment, then retry.';
    case 'overloaded':
      return 'The AI service is experiencing heavy load. Retry in a moment or switch provider.';
    case 'server_error':
      return 'The AI service returned a server error. Retry in a moment or switch provider.';
    case 'timeout':
      return 'The model did not respond in time. Retry to send the message again.';
    case 'stream_drop':
      return 'The stream connection dropped before completion. Retry to send again.';
    case 'ssl_cert_verification':
      return 'Could not verify the secure TLS/SSL connection. Check your proxy or network settings.';
    case 'context_overflow':
      return 'The conversation exceeds the model context window. Compress the chat or start a new session.';
    case 'payload_too_large':
      return 'The message payload was too large for the model. Compress the conversation or trim attachments.';
    case 'model_not_found':
      return 'The requested model is not available on this account. Choose another model to continue.';
    case 'provider_policy_blocked':
      return 'Request was blocked under your account data or privacy settings. Choose another model or provider.';
    case 'content_policy_blocked':
      return 'The AI service declined to answer this message. Edit the message and try again.';
    case 'format_error':
      return 'The provider rejected how the request was structured. Switch provider or check diagnostics.';
    case 'disk_full':
      return 'Your disk is full, so Zavorth could not persist this conversation. Free space, then retry.';
    case 'truncated':
      return 'The model stopped generating before finishing the turn. Retry to request a full reply.';
    case 'invalid_response':
      return 'The provider returned an unreadable response format. Retry in a moment.';
    case 'empty_response':
      return 'The AI service returned an empty reply. Retry in a moment.';
    case 'loop_error':
      return 'The model became stuck in a repetitive loop and was stopped. Start a fresh session or retry.';
    case 'network_error':
      return 'Network request failed. Check your internet connection and retry.';
    default:
      break;
  }

  if (surface.code.startsWith('free_tier_')) {
    return 'Guest chatting is currently unavailable. Sign in or try again shortly.';
  }

  switch (surface.layer) {
    case 'auth':
      return 'The AI service rejected your sign-in. Check your credentials and try again.';
    case 'billing':
      return 'Your account has no credits left for this provider. Top up or switch provider.';
    case 'disk':
      return 'Your disk is full, so Zavorth could not save this conversation. Free some space, then retry.';
    case 'endpoint':
      return 'Zavorth cannot reach your model server. Check that it is running, then send your message again.';
    case 'gateway':
      return 'Zavorth encountered an internal problem starting this reply. Send your message again.';
    case 'provider':
      return 'The AI service could not complete this request. Retry in a moment or switch provider.';
    case 'streaming':
      return 'The connection dropped before the reply finished. Retry to send it again.';
    case 'runtime':
      return 'Zavorth hit an internal problem executing this turn. Send your message again.';
    default:
      return 'An unexpected failure occurred. Retry or copy diagnostic report.';
  }
}
