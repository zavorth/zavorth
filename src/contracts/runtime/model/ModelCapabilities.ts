/**
 * Canonical model capabilities contract (Phase 1 of the runtime unification plan).
 *
 * `ModelCapabilities` describes what a resolved route can do. Values must be
 * backed by evidence: catalog metadata, adapter declarations, live probes or
 * behavioral observation. The existing `ModelToolCallingCapabilityTracker`
 * is the 'observed' evidence source for tool calling.
 */
export const MODEL_CAPABILITIES_CONTRACT_VERSION =
  'model-capabilities/v1' as const;

export type ModelCapabilities = {
  chat: boolean;
  tools: boolean;
  structuredOutput: boolean;
  streaming: boolean;
  vision: boolean;
  reasoning: boolean;
  promptCaching: boolean;
  maxInputTokens?: number;
  maxOutputTokens?: number;
};

/** Where a capability value came from. */
export type CapabilityEvidenceSource =
  | 'catalog'
  | 'adapter'
  | 'probe'
  | 'observed';

/**
 * Evidence record for a single capability value. `value` mirrors the
 * corresponding field of `ModelCapabilities` (boolean or numeric bound).
 */
export type CapabilityEvidence = {
  capability: string;
  value: boolean | string | number;
  source: CapabilityEvidenceSource;
  /** Confidence between 0 and 1 inclusive. */
  confidence: number;
  /** ISO timestamp of the observation. */
  observedAt: string;
  /** Optional ISO timestamp after which the evidence is stale. */
  expiresAt?: string;
};

/** Evidence lookup key: provider + model + protocol + capability. */
export type CapabilityEvidenceKey = {
  providerId: string;
  modelId: string;
  protocol: string;
  capability: string;
};
