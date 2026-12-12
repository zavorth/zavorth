export type ProviderCapability = 'chat' | 'tool_calling' | 'vision' | 'audio' | 'json' | 'reasoning' | 'embedding';

export interface ProviderModelCapability {
  providerType: string;
  modelId: string;
  supportsChat: boolean;
  supportsToolCalling: boolean;
  supportsVision: boolean;
  supportsJsonMode: boolean;
  supportsStreaming: boolean;
  supportsEmbeddings: boolean;
  contextWindow?: number;
}

export class ProviderModelRegistry {
  /**
   * Returns a conservative capability profile for a given provider type and model.
   * If the model or capability is unknown, it defaults to `false` (unsupported).
   */
  public static getCapabilities(providerType: string, modelId?: string): ProviderModelCapability {
    const defaultCaps: ProviderModelCapability = {
      providerType,
      modelId: modelId || 'unknown',
      supportsChat: false,
      supportsToolCalling: false,
      supportsVision: false,
      supportsJsonMode: false,
      supportsStreaming: false,
      supportsEmbeddings: false,
    };

    // Agnostic capability defaults by provider family (no hardcoded deprecated model-version heuristics)
    if (providerType === 'openai' || providerType === 'anthropic' || providerType === 'google') {
      defaultCaps.supportsChat = true;
      defaultCaps.supportsStreaming = true;
      defaultCaps.supportsToolCalling = true;
      defaultCaps.supportsJsonMode = providerType !== 'anthropic';
      defaultCaps.supportsVision = true;

      if (modelId && modelId.toLowerCase().includes('embedding')) {
        defaultCaps.supportsEmbeddings = true;
        defaultCaps.supportsChat = false;
        defaultCaps.supportsToolCalling = false;
        defaultCaps.supportsVision = false;
      }
    } else if (providerType === 'openrouter') {
      defaultCaps.supportsChat = true;
      defaultCaps.supportsStreaming = true;
      defaultCaps.supportsToolCalling = true;
    } else if (providerType === 'ollama') {
      defaultCaps.supportsChat = true;
      defaultCaps.supportsStreaming = true;
      defaultCaps.supportsToolCalling = true;
      if (modelId && modelId.toLowerCase().includes('embed')) {
        defaultCaps.supportsEmbeddings = true;
        defaultCaps.supportsChat = false;
        defaultCaps.supportsToolCalling = false;
      }
    } else if (providerType === 'openai-compatible') {
      defaultCaps.supportsChat = true;
      defaultCaps.supportsStreaming = true;
      defaultCaps.supportsToolCalling = true;
      defaultCaps.supportsJsonMode = true;
    } else {
      // Agnostic default for any custom or plugin-defined provider protocol.
      defaultCaps.supportsChat = true;
      defaultCaps.supportsStreaming = true;
      defaultCaps.supportsToolCalling = true;
      defaultCaps.supportsJsonMode = true;
    }

    return defaultCaps;
  }

  public static hasCapability(capabilities: ProviderModelCapability, capability: ProviderCapability): boolean {
    switch (capability) {
      case 'chat': return capabilities.supportsChat;
      case 'tool_calling': return capabilities.supportsToolCalling;
      case 'vision': return capabilities.supportsVision;
      case 'audio': return false; // Not implemented yet
      case 'json': return capabilities.supportsJsonMode;
      case 'reasoning': return false; // Custom logic needed if we add deepseek-reasoner
      case 'embedding': return capabilities.supportsEmbeddings;
      default: return false; // Conservative
    }
  }
}
