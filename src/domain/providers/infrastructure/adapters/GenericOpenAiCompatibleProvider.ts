import { OpenAICompatibleProvider, type OpenAICompatibleProviderConfig } from '../base/OpenAICompatibleProvider.js';

export interface GenericOpenAiCompatibleConfig extends OpenAICompatibleProviderConfig {
  extraBody?: Record<string, unknown>;
  providerMetadata?: Record<string, unknown>;
}

export class GenericOpenAiCompatibleProvider extends OpenAICompatibleProvider {
  private readonly customExtraBody: Record<string, unknown>;
  private readonly customProviderMetadata: Record<string, unknown>;

  constructor(config: GenericOpenAiCompatibleConfig) {
    super(config);
    this.customExtraBody = config.extraBody ?? {};
    this.customProviderMetadata = config.providerMetadata ?? {};
  }

  protected override get extraBody(): Record<string, unknown> {
    return this.customExtraBody;
  }

  protected override get providerMetadata(): Record<string, unknown> {
    return this.customProviderMetadata;
  }
}
