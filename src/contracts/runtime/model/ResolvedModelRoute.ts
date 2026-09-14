/**
 * Canonical model route contract (Phase 1 of the runtime unification plan).
 *
 * `ResolvedModelRoute` is the single, provider-agnostic description of where a
 * model call is going to be executed: provider, model, protocol, endpoint and
 * credential reference. Raw secrets (API keys, tokens, passwords) must never
 * be present in a route — only `credentialRef`, which names the credential
 * store entry. Routes may be persisted, logged or embedded in receipts, so
 * every field must be safe to serialize.
 */
import type { ModelCapabilities } from './ModelCapabilities.js';
import type { ProviderProtocol } from './ProviderProtocol.js';

export const RESOLVED_MODEL_ROUTE_CONTRACT_VERSION =
  'resolved-model-route/v1' as const;

/** How tool calling is expected to work on the resolved route. */
export type ToolCallingMode = 'native' | 'emulated' | 'unknown';

/** How streaming is expected to work on the resolved route. */
export type StreamingMode = 'native' | 'adapted' | 'unsupported';

/** How structured output is expected to work on the resolved route. */
export type StructuredOutputMode = 'native' | 'repaired' | 'unsupported';

export type ResolvedModelRoute = {
  /** Canonical provider id (e.g. catalog id), never a vendor SDK name. */
  providerId: string;
  /** Canonical model id for the provider, never null — routes always pin a model. */
  modelId: string;
  /** Wire protocol the adapter speaks for this route. */
  protocol: ProviderProtocol;
  /**
   * Normalized endpoint URL (no trailing slash). http/https for every
   * protocol except `bespoke` plugin transports, which are URL-less and
   * carry an empty string.
   */
  baseUrl: string;
  /**
   * Opaque reference to the credential store entry. Never contains the
   * secret itself; empty string when the route needs no credential
   * (e.g. local providers).
   */
  credentialRef: string;
  toolCalling: ToolCallingMode;
  streaming: StreamingMode;
  structuredOutput: StructuredOutputMode;
  capabilities: ModelCapabilities;
  contextWindow?: number;
  /** Id linking this route to its audit receipt. */
  routeReceiptId: string;
  /** Contract version marker for persisted routes. */
  contractVersion: typeof RESOLVED_MODEL_ROUTE_CONTRACT_VERSION;
};
