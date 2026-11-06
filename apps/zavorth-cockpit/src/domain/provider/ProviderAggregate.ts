import { ModelDescriptor } from './ModelDescriptor';

export class ProviderAggregate {
  public constructor(
    public readonly activeModelId: string,
    public readonly fallbackModelId: string | null,
    public readonly models: ReadonlyArray<ModelDescriptor>,
  ) {}

  public static initialize(): ProviderAggregate {
    const defaultModels: ReadonlyArray<ModelDescriptor> = [
      new ModelDescriptor('gemini-2.5-pro', 'Gemini 2.5 Pro', 'gemini', 1_000_000, true, true, false, true),
      new ModelDescriptor('gemini-2.5-flash', 'Gemini 2.5 Flash', 'gemini', 1_000_000, true, true, false, true),
      new ModelDescriptor('claude-3-7-sonnet', 'Claude 3.7 Sonnet', 'anthropic', 200_000, true, true, false, true),
      new ModelDescriptor('gpt-4o', 'GPT-4o', 'openai', 128_000, true, false, false, true),
      new ModelDescriptor('local-deepseek-r1', 'DeepSeek R1 (Ollama)', 'ollama', 32_000, false, true, true, true),
    ];

    return new ProviderAggregate('gemini-2.5-flash', 'local-deepseek-r1', defaultModels);
  }

  public getActiveModel(): ModelDescriptor | undefined {
    return this.models.find((m) => m.modelId === this.activeModelId);
  }

  public selectModel(modelId: string): ProviderAggregate {
    if (!this.models.some((m) => m.modelId === modelId)) {
      return this;
    }
    return new ProviderAggregate(modelId, this.fallbackModelId, this.models);
  }
}
