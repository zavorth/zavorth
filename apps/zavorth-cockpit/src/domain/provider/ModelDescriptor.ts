export type ProviderFamily = 'openai' | 'anthropic' | 'gemini' | 'ollama' | 'openrouter';

export class ModelDescriptor {
  public constructor(
    public readonly modelId: string,
    public readonly name: string,
    public readonly family: ProviderFamily,
    public readonly contextWindowTokens: number,
    public readonly supportsVision: boolean,
    public readonly supportsReasoningEffort: boolean,
    public readonly isLocal: boolean,
    public readonly isAvailable: boolean,
  ) {}
}
