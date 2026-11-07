export type ProviderHealthStatus = 'online' | 'degraded' | 'unconfigured' | 'rate_limited';

export interface ProviderCredentialsRecord {
  readonly providerId: string;
  readonly displayName: string;
  readonly isConfigured: boolean;
  readonly healthStatus: ProviderHealthStatus;
  readonly latencyMs: number;
  readonly endpointUrl?: string;
  readonly lastTestedAt?: number;
}

export interface ProviderKeyVault {
  readonly providers: readonly ProviderCredentialsRecord[];
  readonly activePrimaryProviderId: string;
}

export const DEFAULT_KEY_VAULT: ProviderKeyVault = {
  activePrimaryProviderId: 'google-gemini',
  providers: [
    {
      providerId: 'google-gemini',
      displayName: 'Google Gemini Sovereign Mesh',
      isConfigured: true,
      healthStatus: 'online',
      latencyMs: 142,
      lastTestedAt: Date.now() - 60000,
    },
    {
      providerId: 'anthropic',
      displayName: 'Anthropic Claude Bridge',
      isConfigured: true,
      healthStatus: 'online',
      latencyMs: 285,
      lastTestedAt: Date.now() - 120000,
    },
    {
      providerId: 'openai',
      displayName: 'OpenAI Omni Adapter',
      isConfigured: true,
      healthStatus: 'online',
      latencyMs: 210,
      lastTestedAt: Date.now() - 180000,
    },
    {
      providerId: 'local-ollama',
      displayName: 'Local Sovereign Ollama Host',
      isConfigured: true,
      healthStatus: 'online',
      latencyMs: 18,
      endpointUrl: 'http://127.0.0.1:11434',
      lastTestedAt: Date.now() - 30000,
    },
  ],
};
