export interface ModelOption {
  readonly id: string;
  readonly displayName: string;
  readonly provider: 'nvidia' | 'anthropic' | 'google' | 'openai' | 'local';
  readonly isConfigured: boolean;
  readonly contextLimitTokens: number;
  readonly supportsThinking: boolean;
}

export class ModelCatalog {
  public static readonly AVAILABLE_MODELS: readonly ModelOption[] = [
    {
      id: 'nemotron-3.5-30b',
      displayName: 'Nemotron 3.5 Lightning 30B',
      provider: 'nvidia',
      isConfigured: false,
      contextLimitTokens: 128000,
      supportsThinking: false,
    },
    {
      id: 'claude-3-7-sonnet',
      displayName: 'Claude 3.7 Sonnet',
      provider: 'anthropic',
      isConfigured: true,
      contextLimitTokens: 200000,
      supportsThinking: true,
    },
    {
      id: 'gemini-2-5-pro',
      displayName: 'Gemini 2.5 Pro',
      provider: 'google',
      isConfigured: true,
      contextLimitTokens: 1000000,
      supportsThinking: true,
    },
    {
      id: 'gpt-4o',
      displayName: 'GPT-4o',
      provider: 'openai',
      isConfigured: true,
      contextLimitTokens: 128000,
      supportsThinking: false,
    },
    {
      id: 'ollama-local-deepseek',
      displayName: 'DeepSeek R1 (Local)',
      provider: 'local',
      isConfigured: true,
      contextLimitTokens: 32000,
      supportsThinking: true,
    },
  ];

  public static getDefaultModel(): ModelOption {
    return this.AVAILABLE_MODELS[0]!;
  }

  public static findModelById(id: string): ModelOption {
    return this.AVAILABLE_MODELS.find((m) => m.id === id) ?? this.getDefaultModel();
  }
}
