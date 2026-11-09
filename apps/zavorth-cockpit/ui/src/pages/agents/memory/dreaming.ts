import * as _DreamDomain from "../../../domains/agents/memory/AgentDreamingService.ts";

export type DreamingEntry = _DreamDomain.DreamingEntryEntity;
export type WikiImportInsights = _DreamDomain.WikiImportInsightsModel;
export type WikiOverview = _DreamDomain.WikiOverviewModel;
export type WikiPagePreview = _DreamDomain.WikiPreviewDocument;
export type DreamingReviewPanel = _DreamDomain.DreamingReviewPanelIdentifier;
export type DreamingViewState = _DreamDomain.DreamingViewPersistenceState;
export type DreamingResourceKey = _DreamDomain.DreamingResourceKey;
export type DreamingState = _DreamDomain.DreamingStateModel;
export type DreamDiaryActionMethod = _DreamDomain.DreamDiaryActionMethod;
export type DreamingConfigPathSupport = _DreamDomain.DreamingConfigPathSupportStatus;

export const DREAM_PHRASE_KEYS = _DreamDomain.AGENT_DREAM_CONSOLIDATION_KEYS;
export const createDreamingViewState = _DreamDomain.initializeDreamingViewState;
export const createDreamingState = _DreamDomain.createAgentDreamingState;
export const canCallDreamingMethod = _DreamDomain.verifyDreamingMethodAccess;
export const resolveConfiguredDreaming = _DreamDomain.evaluateConfiguredDreamingMode;
export const loadDreamingResource = _DreamDomain.fetchDreamingResource;
export const clearSettledDreamingRead = _DreamDomain.releaseSettledDreamingRead;
export const runDreamDiaryAction = _DreamDomain.executeDreamDiaryOperation;
export const copyDreamingArchivePath = _DreamDomain.duplicateDreamingArchivePath;
export const resolveDreamingConfigPathSupport = _DreamDomain.evaluateDreamingConfigCompatibility;
export const updateDreamingEnabled = _DreamDomain.mutateDreamingEnabledState;
