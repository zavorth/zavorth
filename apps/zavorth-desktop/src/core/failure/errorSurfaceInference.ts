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

  if (normalized.includes('429') || normalized.includes('rate_limit') || normalized.includes('rate limit') || normalized.includes('too many requests')) {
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
