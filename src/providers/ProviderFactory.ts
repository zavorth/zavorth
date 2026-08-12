import { UNIVERSAL_PROVIDER_CATALOG, ProviderCatalogEntry } from '../services/providers/catalog/UniversalProviderCatalog';
import { ZavorthProviderFuzzyResolver } from '../services/providers/catalog/ZavorthProviderFuzzyResolver';
import { ZavorthUniversalDynamicAdapter } from './ZavorthUniversalDynamicAdapter';

export interface RuntimeTarget {
  providerName: string;
  modelName?: string;
  runtimeSupported: boolean;
}

export class ProviderFactory {
  private static resolver = new ZavorthProviderFuzzyResolver();
  private static catalog = UNIVERSAL_PROVIDER_CATALOG;
  private static idToEntry = new Map<string, ProviderCatalogEntry>();

  static {
    for (const entry of ProviderFactory.catalog) {
      ProviderFactory.idToEntry.set(entry.id, entry);
    }
  }

  static normalizeProviderName(input: string): string {
    const match = this.resolver.resolveProviderInput(input);
    return match.provider.id;
  }

  static resolveRuntimeTarget(input: string): RuntimeTarget {
    const match = this.resolver.resolveProviderInput(input);
    const provider = match.provider;
    return {
      providerName: provider.id,
      modelName: match.requestedModel,
      runtimeSupported: provider.runtimeSupported,
    };
  }

  static buildSingleProvider(target: RuntimeTarget): ZavorthUniversalDynamicAdapter {
    const entry = this.idToEntry.get(target.providerName);
    if (!entry) {
      throw new Error(`Provider ${target.providerName} not registered`);
    }
    if (!entry.runtimeSupported) {
      throw new Error(`Provider ${target.providerName} cannot be used as a chat model`);
    }
    return new ZavorthUniversalDynamicAdapter({
      providerId: entry.id,
      baseUrl: this.getBaseUrl(entry),
      apiKey: process.env[entry.envKey] || '',
      defaultModel: entry.defaultModel || 'gpt-4o',
      protocol: entry.protocol,
    });
  }

  private static getBaseUrl(entry: ProviderCatalogEntry): string {
    const urls: Record<string, string> = {
      openai: 'https://api.openai.com/v1',
      anthropic: 'https://api.anthropic.com/v1',
      gemini: 'https://generativelanguage.googleapis.com/v1beta',
      groq: 'https://api.groq.com/openai/v1',
      perplexity: 'https://api.perplexity.ai',
      together: 'https://api.together.xyz/v1',
      fireworks: 'https://api.fireworks.ai/inference/v1',
      deepseek: 'https://api.deepseek.com/v1',
      mistral: 'https://api.mistral.ai/v1',
      cohere: 'https://api.cohere.ai/v1',
      xai: 'https://api.x.ai/v1',
      openrouter: 'https://openrouter.ai/api/v1',
      portkey: 'https://api.portkey.ai/v1',
      liteLLM: 'http://localhost:4000/v1',
      cerebras: 'https://api.cerebras.ai/v1',
      sambanova: 'https://api.sambanova.ai/v1',
      kimi: 'https://api.moonshot.cn/v1',
      zhipu: 'https://open.bigmodel.cn/api/paas/v4',
      baichuan: 'https://api.baichuan-ai.com/v1',
      minimax: 'https://api.minimax.chat/v1',
      qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      ollama: 'http://localhost:11434/v1',
      lmstudio: 'http://localhost:1234/v1',
      jan: 'http://localhost:1337/v1',
      gpt4all: 'http://localhost:4891/v1',
      'llama.cpp': 'http://localhost:8080/v1',
    };
    return urls[entry.id] || 'https://api.openai.com/v1';
  }
}