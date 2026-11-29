export type SelectionStrategy = 'cheapest' | 'balanced' | 'freshest';

export interface CandidateCapabilities {
  readonly attachment: boolean;
  readonly reasoning: boolean;
  readonly toolCall: boolean;
  readonly tags: readonly string[];
  readonly outputText?: boolean;
  readonly contextLength?: number;
}

export interface CandidateModel {
  readonly providerId: string;
  readonly modelId: string;
  readonly costInput: number | null;
  readonly costOutput: number | null;
  readonly freshnessDays: number | null;
  readonly historyRate: number | null;
  readonly tombstoned: boolean;
  readonly capabilities: CandidateCapabilities;
  readonly apiKeyEnvs: readonly string[];
}

export interface CapabilityFilter {
  readonly attachment?: boolean;
  readonly reasoning?: boolean;
  readonly toolCall?: boolean;
  readonly tags?: readonly string[];
  readonly outputText?: boolean;
  readonly minContextLength?: number;
}

export interface ModelPin {
  readonly providerId?: string;
  readonly modelId: string;
  readonly source: 'caller' | 'config' | 'env';
}

export interface SelectionRequest {
  readonly task: string;
  readonly providerId?: string;
  readonly require?: CapabilityFilter;
  readonly strategy?: SelectionStrategy;
  readonly pin?: ModelPin;
  readonly pinEnvKeys?: readonly string[];
  readonly env?: Record<string, string | undefined>;
  readonly limit?: number;
}

export interface ScoredCandidate extends CandidateModel {
  readonly score: number;
}

export type SelectionSource = 'pin' | 'engine' | 'none';

export type SelectionErrorCode = 'CATALOG_UNAVAILABLE' | 'NO_CANDIDATES' | 'PIN_UNUSABLE';

export interface SelectionResult {
  readonly task: string;
  readonly strategy: SelectionStrategy;
  readonly source: SelectionSource;
  readonly winner: ScoredCandidate | null;
  readonly ranked: readonly ScoredCandidate[];
  readonly explanation: readonly string[];
  readonly warnings: readonly string[];
  readonly error?: { readonly code: SelectionErrorCode; readonly message: string };
}
