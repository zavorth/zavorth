/**
 * Canonical runtime receipt contract (Phase 1 of the runtime unification plan).
 *
 * A route receipt records how a model route was resolved and attempted, in a
 * form safe for persistence, logs and diagnostics. Receipts must never
 * contain secrets, prompt content or tool results.
 */
import type { ProviderProtocol } from './ProviderProtocol.js';
import type { ResolvedModelRoute } from './ResolvedModelRoute.js';

export const RUNTIME_ROUTE_RECEIPT_CONTRACT_VERSION =
  'runtime-route-receipt/v1' as const;

export type RouteAttemptStatus =
  | 'skipped_unavailable'
  | 'failed'
  | 'succeeded';

export type RouteAttempt = {
  providerId: string;
  modelId: string | null;
  protocol: ProviderProtocol;
  status: RouteAttemptStatus;
  fallback: boolean;
  durationMs: number;
  /** Sanitized error class or message; never raw secrets. */
  error?: string;
};

export type RuntimeRouteReceipt = {
  id: string;
  contractVersion: typeof RUNTIME_ROUTE_RECEIPT_CONTRACT_VERSION;
  source: 'CanonicalModelRuntime';
  requestedProviderId: string;
  primaryProviderId: string;
  resolvedProviderId: string;
  resolvedModelId: string | null;
  fallbackAllowed: boolean;
  fallbackUsed: boolean;
  /** Sanitized provider chain considered during resolution. */
  providerChain: string[];
  attempts: RouteAttempt[];
  /** Resolved route snapshot, safe for serialization. */
  route: ResolvedModelRoute;
  request: {
    messageCount: number;
    toolCount: number;
    inputChars: number;
  };
  generatedAt: string;
};

/** Receipt guarantees enforced at construction time. */
export type RouteReceiptGuarantees = {
  noSecretValuesSerialized: true;
  sanitizedErrorMessages: true;
};
