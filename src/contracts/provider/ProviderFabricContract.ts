export type ProviderHealthState = 'healthy' | 'degraded' | 'open' | 'closed';

export interface ProviderFabricDescriptor {
  id: string;
  capabilities: string[];
  regions: string[];
  privacy: 'local' | 'vpc' | 'public-cloud' | string;
  estimatedInputCostPerMillion: number | null;
  estimatedOutputCostPerMillion: number | null;
  expectedLatencyMs: number;
  maxContextTokens: number;
  credentialRefs: string[];
  enabled: boolean;
  metadata?: Record<string, unknown>;
}

export interface ProviderFabricPolicy {
  requiredCapabilities?: string[];
  allowedRegions?: string[];
  maximumPrivacy?: 'local' | 'vpc' | 'public-cloud';
  maximumEstimatedCost?: number;
  weights?: {
    latency?: number;
    cost?: number;
  };
}

export interface ProviderFabricDecideOptions {
  descriptors: ProviderFabricDescriptor[];
  policy?: ProviderFabricPolicy;
  health?: Record<string, ProviderHealthState>;
  estimatedInputTokens?: number;
  estimatedOutputTokens?: number;
}

export interface ProviderCandidateEvaluation {
  providerId: string;
  eligible: boolean;
  score: number;
  blockers: string[];
  reasons: string[];
}

export interface ProviderFabricDecision {
  selectedProviderId: string | null;
  fallbackProviderIds: string[];
  explain: string[];
  candidates: ProviderCandidateEvaluation[];
  budget: {
    estimatedCost: number | null;
  };
}

export interface ProviderCertificationCheck {
  id: string;
  status: 'pass' | 'fail';
  detail?: string;
}

export interface ProviderCertificationResult {
  certified: boolean;
  checks: ProviderCertificationCheck[];
}
