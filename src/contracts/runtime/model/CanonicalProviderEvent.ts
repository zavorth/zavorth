/**
 * Canonical Provider Request Event — ADR-010.
 *
 * Single-authority provider-request ledger. Every real outbound provider attempt
 * receives a stable unique event ID before dispatch. Retries of the same logical
 * attempt share the event ID (idempotent); distinct attempts get distinct IDs.
 * Circuit/availability skips are NOT provider requests and do not create events.
 */
import { CONTRACTS } from '../../registry.js';
import type { ResolvedModelRoute } from './ResolvedModelRoute.js';

export const CANONICAL_PROVIDER_EVENT_CONTRACT_VERSION = CONTRACTS.CANONICAL_PROVIDER_EVENT;

/**
 * Token measurement origin — where the count came from.
 * - provider-reported: provider returned the count in its response
 * - estimated: locally estimated from prompt/response text
 * - unpriced: provider reported tokens but pricing is unavailable
 */
export type TokenMeasurementOrigin =
  | 'provider-reported'
  | 'estimated'
  | 'unpriced';

/**
 * Canonical token usage with explicit origin per class.
 * Each class is independently measured and may have different origins.
 */
export type CanonicalTokenUsage = {
  input: { count: number; origin: TokenMeasurementOrigin };
  output: { count: number; origin: TokenMeasurementOrigin };
  cacheRead?: { count: number; origin: TokenMeasurementOrigin };
  cacheWrite?: { count: number; origin: TokenMeasurementOrigin };
  reasoning?: { count: number; origin: TokenMeasurementOrigin };
};

/**
 * Pricing state for the event — exactly three states per ADR-010.
 * - provider-reported: provider returned a cost (e.g., Anthropic, OpenRouter)
 * - estimated: we have pricing snapshot and calculated cost
 * - unpriced: tokens exist but no pricing available; NEVER presented as free/zero
 */
export type PricingState =
  | 'provider-reported'
  | 'estimated'
  | 'unpriced';

/**
 * Immutable pricing snapshot captured at event time.
 */
export type PricingSnapshot = {
  version: string;           // e.g., "model-catalog-cache/v2@2026-11-24"
  inputPerMillion: number;   // microUSD per 1M input tokens
  outputPerMillion: number;  // microUSD per 1M output tokens
  cacheReadPerMillion?: number;
  cacheWritePerMillion?: number;
  reasoningPerMillion?: number;
  source: 'catalog' | 'user-override' | 'provider-reported';
};

/**
 * Cost breakdown in integer microUSD.
 */
export type CostBreakdown = {
  inputCost: number;
  outputCost: number;
  cacheReadCost?: number;
  cacheWriteCost?: number;
  reasoningCost?: number;
  totalMicroUsd: number;
  pricingState: PricingState;
  pricingSnapshot: PricingSnapshot;
};

/**
 * Provider request attempt classification.
 * - live: the primary attempt that went to the provider
 * - fallback: a fallback provider/model after the primary failed
 * - retry: a retry of the same provider/model (SDK-internal or explicit)
 * - repair: a repair request (e.g., JSON schema repair)
 * - multimodal-rollback: a retry with reduced modality
 * - key-rotation: a retry after API key rotation
 * - sdk-internal: an SDK-internal retry not visible to the caller
 */
export type ProviderAttemptKind =
  | 'live'
  | 'fallback'
  | 'retry'
  | 'repair'
  | 'multimodal-rollback'
  | 'key-rotation'
  | 'sdk-internal';

/**
 * Canonical provider request event.
 * Identity: (source, sourceEventId) — globally unique per real provider call.
 * Each real outbound attempt gets a stable UUID before dispatch.
 */
export type CanonicalProviderEvent = {
  /** Contract version for schema evolution. */
  contractVersion: typeof CANONICAL_PROVIDER_EVENT_CONTRACT_VERSION;

  /** Source system that emitted this event (e.g., 'LlmRuntimeService'). */
  source: string;

  /** Globally unique event ID assigned BEFORE provider dispatch. */
  sourceEventId: string;

  /** Provider and model that were actually called. */
  providerName: string;
  modelName: string | null;

  /** Attempt classification. */
  attemptKind: ProviderAttemptKind;

  /** Logical attempt number within the provider chain (1 = first live attempt). */
  attemptNumber: number;

  /** Whether this attempt was a fallback provider/model. */
  fallback: boolean;

  /** Route receipt from the execution loop. */
  routeReceipt: CanonicalRouteReceipt;

  /** Request correlation IDs. */
  requestId: string;
  runId?: string;
  sessionId?: string;
  turnId?: string;

  /** Provider-reported request ID when available (e.g., Anthropic message ID, OpenAI request ID). */
  providerRequestId?: string;

  /** Tokens with explicit measurement origin per class. */
  tokens: CanonicalTokenUsage;

  /** Cost in integer microUSD with pricing provenance. */
  cost: CostBreakdown;

  /** Timing. */
  startedAt: string;      // ISO timestamp
  completedAt?: string;   // ISO timestamp (absent if still in-flight or failed)

  /** Outcome. */
  status: 'in-flight' | 'succeeded' | 'failed';
  error?: string;

  /** Duration in milliseconds (when completed). */
  durationMs?: number;
};

/**
 * Minimal route receipt for the canonical event (projection from LlmRuntimeRouteReceipt).
 */
export type CanonicalRouteReceipt = {
  requestedProviderName: string;
  primaryProviderName: string;
  providerName: string;
  modelName: string | null;
  fallbackAllowed: boolean;
  fallbackUsed: boolean;
  providerChain: string[];
  attempts: Array<{
    providerName: string;
    modelName: string | null;
    status: 'skipped_unavailable' | 'failed' | 'succeeded';
    fallback: boolean;
    durationMs: number;
    error?: string;
  }>;
};

/**
 * Budget reservation for strict pre-call checking.
 * Pending reservations are included in budget calculations.
 */
export type BudgetReservation = {
  reservationId: string;
  apiKeyId: string;
  estimatedCostMicroUsd: number;
  createdAt: string;
  expiresAt: string;
  status: 'pending' | 'committed' | 'released';
  sourceEventId?: string;  // Linked to canonical event when committed
};

/**
 * Canonical query options for pagination without full loads.
 */
export type CanonicalEventQuery = {
  /** Cursor for pagination (event ID or timestamp). */
  cursor?: string;
  /** Maximum events to return. */
  limit?: number;
  /** Filter by provider. */
  providerName?: string;
  /** Filter by model. */
  modelName?: string;
  /** Filter by session. */
  sessionId?: string;
  /** Filter by run. */
  runId?: string;
  /** Filter by time range (ISO strings). */
  since?: string;
  until?: string;
  /** Filter by status. */
  status?: CanonicalProviderEvent['status'];
  /** Filter by attempt kind. */
  attemptKind?: ProviderAttemptKind;
};

/**
 * Aggregation result for dashboards/budgets — computed in SQL, no full loads.
 */
export type CanonicalEventAggregation = {
  totalEvents: number;
  totalTokens: { input: number; output: number; cacheRead: number; cacheWrite: number; reasoning: number };
  totalCostMicroUsd: number;
  byProvider: Record<string, { events: number; tokens: number; costMicroUsd: number }>;
  byModel: Record<string, { events: number; tokens: number; costMicroUsd: number }>;
  byPricingState: Record<PricingState, { events: number; costMicroUsd: number }>;
};