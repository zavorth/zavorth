import { ModelSelectionEngine } from './ModelSelectionEngine.js';
import { TombstoneStore } from './TombstoneStore.js';
import { loadCatalogCandidates } from './catalogAdapter.js';
import type { SelectionRequest, SelectionResult } from './types.js';

export type {
  CapabilityFilter,
  CandidateCapabilities,
  CandidateModel,
  ModelPin,
  ScoredCandidate,
  SelectionErrorCode,
  SelectionRequest,
  SelectionResult,
  SelectionSource,
  SelectionStrategy,
} from './types.js';
export { ModelSelectionEngine, resolveEnvModelPin } from './ModelSelectionEngine.js';
export type { SelectionEngineDeps } from './ModelSelectionEngine.js';
export { STRATEGY_WEIGHTS, scoreCandidates } from './ScoringPolicy.js';
export type { ScoringWeights } from './ScoringPolicy.js';
export { TombstoneStore } from './TombstoneStore.js';
export type { TombstoneEntry } from './TombstoneStore.js';
export { loadCatalogCandidates } from './catalogAdapter.js';

let defaultEngine: ModelSelectionEngine | null = null;
let defaultTombstones: TombstoneStore | null = null;

export function getDefaultTombstoneStore(): TombstoneStore {
  if (!defaultTombstones) defaultTombstones = new TombstoneStore();
  return defaultTombstones;
}

export function getDefaultModelSelectionEngine(): ModelSelectionEngine {
  if (!defaultEngine) {
    defaultEngine = new ModelSelectionEngine({
      loadCandidates: loadCatalogCandidates,
      tombstones: getDefaultTombstoneStore(),
    });
  }
  return defaultEngine;
}

export function selectModel(req: SelectionRequest): SelectionResult {
  return getDefaultModelSelectionEngine().select(req);
}
