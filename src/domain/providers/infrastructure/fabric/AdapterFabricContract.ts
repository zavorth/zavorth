/**
 * Universal Adapter Fabric — canonical contract.
 *
 * Every adapter in the system declares the same three things: which modality
 * it serves, how it delivers a result (sync, stream or async job), and which
 * input kinds it accepts. The Fabric stores that declaration in one registry
 * for all modalities, so callers resolve an adapter by capability instead of
 * importing a modality-specific registry.
 *
 * The adapter instance itself is intentionally typed as `unknown` here: the
 * Fabric is an index, not an execution engine. Each modality keeps its own
 * contract and behavior; the Fabric only answers "who can do this?".
 */

import type { ProviderJobAdapter } from './ProviderJobLifecycle.js';

/** Modalities the Fabric indexes. */
export type FabricModality =
  | 'chat'
  | 'image'
  | 'video'
  | 'speech'
  | 'transcription'
  | 'embedding';

/** How a modality delivers its result. */
export type FabricDelivery = 'sync' | 'stream' | 'job';

/** Input kinds an adapter accepts. */
export type FabricInputKind = 'text' | 'image' | 'audio' | 'video' | 'file';

export interface FabricAdapterDescriptor {
  /** Stable id of this registration (adapter id, not provider id). */
  adapterId: string;
  /** Provider that owns the adapter. */
  providerId: string;
  modality: FabricModality;
  delivery: FabricDelivery;
  inputs: FabricInputKind[];
  /** Model served by this registration, when the adapter is model-bound. */
  modelId?: string | null;
  /** The modality-specific adapter instance (never interpreted here). */
  adapter: unknown;
  /** Required when `delivery` is `job`; drives submit/poll/cancel. */
  job?: ProviderJobAdapter | null;
  /** Free-form evidence (transport, legacy registry, source pack). */
  metadata?: Record<string, unknown> | null;
}
