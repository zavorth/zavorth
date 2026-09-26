export type UserProviderSelection = {
  providerId: string | null;
  modelId: string | null;
  routeId: string | null;
  familyId: string | null;
  secondaryModelId: string | null;
  fallbackProviderIds: string[];
  source: 'request' | 'env' | 'preference' | 'none';
  configured: boolean;
};

export type LiveProviderFamily = string;

export type ResolvedLiveCredentials = {
  family: LiveProviderFamily | null;
  providerId: string;
  modelId: string;
  apiKey: string;
  selection: UserProviderSelection;
  credentialSource: 'selection' | 'single-key-infer' | 'none';
  reason?: string;
};

export type LiveHttpRequest = {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
};

export type LiveHttpResponse = {
  status: number;
  body: string;
};

export type LiveHarnessResult = {
  status: 'pass' | 'fail' | 'blocked';
  notes: string;
  evidence: Record<string, unknown>;
};

export type LiveProbeRequestContext = {
  requestWithRateLimitRetry: (req: LiveHttpRequest) => Promise<LiveHttpResponse & { rateLimitRetries: number }>;
  modelCascade: (family: LiveProviderFamily, preferredModel: string | null | undefined, enabled: boolean) => string[];
  requestedModel: (family: LiveProviderFamily, modelId: string | null | undefined) => string;
  enableModelFallbackOnRateLimit: boolean;
  env: NodeJS.ProcessEnv;
  t: (key: string, fallback: string, vars?: Record<string, string>) => string;
};

export interface ILiveProviderProbeAdapter {
  readonly family: LiveProviderFamily;
  probe(creds: ResolvedLiveCredentials, ctx: LiveProbeRequestContext): Promise<LiveHarnessResult>;
  multiStep(
    creds: ResolvedLiveCredentials,
    expectedMarker: string,
    toolResult: () => string,
    ctx: LiveProbeRequestContext,
  ): Promise<LiveHarnessResult>;
}
