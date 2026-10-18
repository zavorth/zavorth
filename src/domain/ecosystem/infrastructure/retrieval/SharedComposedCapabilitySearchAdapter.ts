import { ComposedCapabilitySearchAdapter } from './ComposedCapabilitySearchAdapter.js';

/**
 * Shared composed retrieval index (Frente P — production wiring).
 *
 * ONE process-wide ComposedCapabilitySearchAdapter: the skill selection
 * flow, the tool-repair catalog and the delegated capability arsenal all
 * index into their own per-source corpora of the SAME adapter, so every
 * consumer's search sees the union. First call initializes the shared
 * instance (first-wins, mirroring the gateway composition root); tests
 * drop it with the reset seam.
 */
let sharedAdapter: ComposedCapabilitySearchAdapter | null = null;

export function getSharedComposedCapabilitySearchAdapter(): ComposedCapabilitySearchAdapter {
  if (!sharedAdapter) {
    sharedAdapter = new ComposedCapabilitySearchAdapter();
  }
  return sharedAdapter;
}

/** Test-only seam: drops the shared instance so the next call re-creates it. */
export function resetSharedComposedCapabilitySearchAdapterForTests(): void {
  sharedAdapter = null;
}
