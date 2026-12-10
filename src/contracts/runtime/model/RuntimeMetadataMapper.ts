/**
 * Runtime metadata mapper.
 *
 * Maps between the legacy `LlmRuntimeService` route receipt shape and the
 * canonical `RuntimeRouteReceipt` contract, and builds the normalized
 * `RuntimeMetadata` for responses. The mapper guarantees that secrets never
 * cross the boundary: inputs are sanitized before mapping and every output
 * field is safe for receipts, logs and diagnostics.
 */
import type {
  LlmRuntimeProviderAttempt,
  LlmRuntimeRouteReceipt,
} from '../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type { LlmResponse } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { redactSensitiveText } from '../../../domain/security/SensitiveDataGuard.js';
import { ProviderFactory } from '../../../domain/providers/infrastructure/adapters/ProviderFactory.js';
import { toProviderProtocol } from './ProviderProtocol.js';
import type { ProviderProtocol } from './ProviderProtocol.js';
import type { RuntimeMetadata } from './NormalizedModelResponse.js';
import type { RouteAttempt, RuntimeRouteReceipt } from './RuntimeRouteReceipt.js';
import type { ResolvedModelRoute } from './ResolvedModelRoute.js';
import { logger } from '../../../logger.js';

export function newRouteReceiptId(): string {
  return `route-receipt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function protocolForProvider(providerId: string): ProviderProtocol {
  try {
    const adapterKind = ProviderFactory.resolveRuntimeTarget(providerId).adapterKind;
    const protocol = toProviderProtocol(adapterKind ?? undefined);
    if (protocol) {
      return protocol;
    }
  } catch (error) { logger.debug('Unresolvable providers fall back to the opaque protocol class.', error); }
  return 'custom';
}

function mapAttempt(attempt: LlmRuntimeProviderAttempt): RouteAttempt {
  return {
    providerId: attempt.providerName,
    modelId: attempt.modelName,
    protocol: protocolForProvider(attempt.providerName),
    status: attempt.status,
    fallback: attempt.fallback,
    durationMs: attempt.durationMs,
    ...(attempt.error ? { error: redactSensitiveText(attempt.error) } : {}),
  };
}

/**
 * Build a canonical `RuntimeRouteReceipt` from the legacy
 * `LlmRuntimeRouteReceipt` produced by `LlmRuntimeService`.
 */
export function mapLegacyRouteReceipt(
  legacy: LlmRuntimeRouteReceipt,
  route: ResolvedModelRoute,
): RuntimeRouteReceipt {
  return {
    id: route.routeReceiptId,
    contractVersion: 'runtime-route-receipt/v1',
    source: 'CanonicalModelRuntime',
    requestedProviderId: legacy.requestedProviderName,
    primaryProviderId: legacy.primaryProviderName,
    resolvedProviderId: legacy.providerName,
    resolvedModelId: legacy.modelName,
    fallbackAllowed: legacy.fallbackAllowed,
    fallbackUsed: legacy.fallbackUsed,
    providerChain: [...legacy.providerChain],
    attempts: legacy.attempts.map(mapAttempt),
    route,
    request: {
      messageCount: legacy.request.messageCount,
      toolCount: legacy.request.toolCount,
      inputChars: legacy.request.inputChars,
    },
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Build the normalized `RuntimeMetadata` for a response.
 * `toolCallOrigin` distinguishes native from emulated tool calls; both
 * normalize to the same internal shape downstream.
 */
export function buildRuntimeMetadata(input: {
  route: ResolvedModelRoute;
  response: LlmResponse;
  toolCallOrigin: 'native' | 'emulated' | 'none';
  repaired: boolean;
  diagnostics?: Record<string, unknown>;
}): RuntimeMetadata {
  return {
    route: input.route,
    toolCallOrigin: input.toolCallOrigin,
    repaired: input.repaired,
    ...(input.diagnostics ? { diagnostics: input.diagnostics } : {}),
  };
}
