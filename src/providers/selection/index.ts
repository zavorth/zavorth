/**
 * @deprecated Legacy root path kept for strangler compatibility until M13.
 */
export type { CapabilityFilter, CandidateCapabilities, CandidateModel, ModelPin, ScoredCandidate, SelectionErrorCode, SelectionRequest, SelectionResult, SelectionSource, SelectionStrategy, SelectionEngineDeps, ScoringWeights, TombstoneEntry } from '../../domain/providers/infrastructure/selection/index.js';
export { ModelSelectionEngine, resolveEnvModelPin, STRATEGY_WEIGHTS, scoreCandidates, TombstoneStore, loadCatalogCandidates, getDefaultTombstoneStore, getDefaultModelSelectionEngine, selectModel } from '../../domain/providers/infrastructure/selection/index.js';
