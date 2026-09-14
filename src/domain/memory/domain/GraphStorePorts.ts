import type { SemanticFact } from './SemanticFactPorts.js';

export type PersistedFactRef = {
  nodeAId: string;
  nodeBId: string;
  edgeId: string;
  /** Optional create/update flags so callers can report persistence stats. */
  nodeACreated?: boolean;
  nodeBCreated?: boolean;
  edgeCreated?: boolean;
};

/** Persistence contract for consolidated facts. Domain never touches a store directly. */
export type FactStorePort = {
  persistFact(fact: SemanticFact): PersistedFactRef;
};

export type MemoryDomainEvent =
  | { type: 'facts-consolidated'; count: number }
  | { type: 'facts-pending'; count: number; reason: string };
