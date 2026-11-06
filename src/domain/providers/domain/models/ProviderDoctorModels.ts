/**
 * Provider Doctor Domain Models
 *
 * Strictly-typed domain models for provider health diagnostics,
 * capability detection, and multimodal content negotiation auditing.
 */

export interface ProviderStatusSummary {
  readonly id: string;
  readonly name: string;
  readonly category: 'cloud' | 'silicon' | 'asian_global' | 'search_rag' | 'local' | 'aggregator';
  readonly configured: boolean;
  readonly secretEnvKeys: readonly string[];
  readonly activeSecretKey?: string;
  readonly defaultModel?: string;
  readonly modelHint: string;
  readonly source: 'env' | 'local-default' | 'config' | 'missing';
  readonly protocol: string;
  readonly supportsVision: boolean;
  readonly healthStatus: 'healthy' | 'unconfigured' | 'degraded' | 'error';
  readonly message?: string;
}

export interface ContentNegotiationAudit {
  readonly active: boolean;
  readonly multimodalReadyProviders: readonly string[];
  readonly textOnlyProviders: readonly string[];
  readonly extractorReady: boolean;
  readonly recommendations: readonly string[];
}

export interface ProviderDoctorReport {
  readonly timestamp: string;
  readonly ready: boolean;
  readonly configuredCount: number;
  readonly totalProvidersCount: number;
  readonly providers: readonly ProviderStatusSummary[];
  readonly recommendations: readonly string[];
  readonly nextActions: readonly string[];
  readonly contentNegotiation: ContentNegotiationAudit;
}
