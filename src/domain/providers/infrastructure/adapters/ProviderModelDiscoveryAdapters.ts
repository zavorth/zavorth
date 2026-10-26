import { logger } from '../../../../logger.js';
import { safeFetch } from '../../../../domain/security/SafeFetchService.js';
import type {
  DiscoveredCatalogModel,
  IProviderModelDiscoveryAdapter,
} from '../../../../domain/providers/domain/ProviderModelDiscoveryPort.js';

function isModelTextChar(char: string): boolean {
  return (char >= 'a' && char <= 'z') || (char >= '0' && char <= '9') || char === '.';
}

function splitModelText(value: string): Set<string> {
  const tokens = new Set<string>();
  let current = '';
  for (const char of String(value || '').toLowerCase()) {
    if (isModelTextChar(char)) {
      current += char;
      continue;
    }
    if (current) {
      tokens.add(current);
      current = '';
    }
  }
  if (current) {
    tokens.add(current);
  }
  return tokens;
}

export function modelHasAnyToken(value: string, candidates: string[]): boolean {
  const tokens = splitModelText(value);
  for (const candidate of candidates) {
    if (tokens.has(candidate)) {
      return true;
    }
  }
  return false;
}

export class GeminiModelDiscoveryAdapter implements IProviderModelDiscoveryAdapter {
  public readonly providerId = 'gemini';
  public readonly aliases = ['google', 'google-vertex'] as const;

  public hasCredentials(): boolean {
    return Boolean(String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim());
  }

  public async discoverModels(): Promise<DiscoveredCatalogModel[]> {
    const key = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
    if (!key) return [];

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`;
      const res = await safeFetch(url, {}, { serviceName: 'LLM role Gemini model catalog' });
      if (!res.ok) {
        logger.debug(`[GeminiModelDiscovery] Live discovery returned status ${res.status}`);
        return [];
      }
      const data = (await res.json()) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      const discovered: DiscoveredCatalogModel[] = [];
      for (const model of data.models || []) {
        const methods = model.supportedGenerationMethods || [];
        if (!methods.includes('generateContent')) continue;
        const rawId = String(model.name || '').trim();
        const id = rawId.startsWith('models/') ? rawId.slice('models/'.length).trim() : rawId;
        if (!id) continue;
        const tier: DiscoveredCatalogModel['tier'] = modelHasAnyToken(id, ['pro', 'ultra', 'exp'])
          ? 'strong'
          : modelHasAnyToken(id, ['flash', 'lite', 'mini'])
            ? 'fast'
            : 'balanced';
        discovered.push({
          provider: 'gemini',
          model: id,
          family: 'gemini',
          tier,
          aliases: [id.toLowerCase()],
        });
      }
      return discovered;
    } catch (error: unknown) {
      logger.debug('[GeminiModelDiscovery] Live discovery failed; falling back to static/dynamic catalog', error);
      return [];
    }
  }
}

export class OpenAiModelDiscoveryAdapter implements IProviderModelDiscoveryAdapter {
  public readonly providerId = 'openai';

  public hasCredentials(): boolean {
    return Boolean(String(process.env.OPENAI_API_KEY || '').trim());
  }

  public async discoverModels(): Promise<DiscoveredCatalogModel[]> {
    const key = String(process.env.OPENAI_API_KEY || '').trim();
    if (!key) return [];

    try {
      const res = await safeFetch(
        'https://api.openai.com/v1/models',
        {
          headers: { Authorization: `Bearer ${key}` },
        },
        { serviceName: 'LLM role OpenAI model catalog' },
      );
      if (!res.ok) {
        logger.debug(`[OpenAiModelDiscovery] Live discovery returned status ${res.status}`);
        return [];
      }
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      const discovered: DiscoveredCatalogModel[] = [];
      for (const model of data.data || []) {
        const id = String(model.id || '').trim();
        if (!id.startsWith('gpt-')) continue;
        const tier: DiscoveredCatalogModel['tier'] = modelHasAnyToken(id, ['mini', 'nano'])
          ? 'fast'
          : modelHasAnyToken(id, ['4o', '4.1', 'o1', 'o3'])
            ? 'strong'
            : 'balanced';
        discovered.push({
          provider: 'openai',
          model: id,
          family: 'gpt',
          tier,
          aliases: [id.toLowerCase()],
        });
      }
      return discovered;
    } catch (error: unknown) {
      logger.debug('[OpenAiModelDiscovery] Live discovery failed; falling back to static/dynamic catalog', error);
      return [];
    }
  }
}

export class AnthropicModelDiscoveryAdapter implements IProviderModelDiscoveryAdapter {
  public readonly providerId = 'anthropic';

  public hasCredentials(): boolean {
    return Boolean(String(process.env.ANTHROPIC_API_KEY || '').trim());
  }

  public async discoverModels(): Promise<DiscoveredCatalogModel[]> {
    const key = String(process.env.ANTHROPIC_API_KEY || '').trim();
    if (!key) return [];

    try {
      const res = await safeFetch(
        'https://api.anthropic.com/v1/models',
        {
          headers: {
            'x-api-key': key,
            'anthropic-version': '2023-06-01',
          },
        },
        { serviceName: 'LLM role Anthropic model catalog' },
      );
      if (!res.ok) {
        logger.debug(`[AnthropicModelDiscovery] Live discovery returned status ${res.status}`);
        return [];
      }
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      const discovered: DiscoveredCatalogModel[] = [];
      for (const model of data.data || []) {
        const id = String(model.id || '').trim();
        if (!id) continue;
        const tier: DiscoveredCatalogModel['tier'] = modelHasAnyToken(id, ['haiku', 'fast'])
          ? 'fast'
          : modelHasAnyToken(id, ['opus', 'sonnet'])
            ? 'strong'
            : 'balanced';
        discovered.push({
          provider: 'anthropic',
          model: id,
          family: 'claude',
          tier,
          aliases: [id.toLowerCase()],
        });
      }
      return discovered;
    } catch (error: unknown) {
      logger.debug('[AnthropicModelDiscovery] Live discovery failed; falling back to static/dynamic catalog', error);
      return [];
    }
  }
}

export class XAiModelDiscoveryAdapter implements IProviderModelDiscoveryAdapter {
  public readonly providerId = 'xai';

  public hasCredentials(): boolean {
    return Boolean(String(process.env.XAI_API_KEY || process.env.GROK_API_KEY || '').trim());
  }

  public async discoverModels(): Promise<DiscoveredCatalogModel[]> {
    const key = String(process.env.XAI_API_KEY || process.env.GROK_API_KEY || '').trim();
    if (!key) return [];

    try {
      const res = await safeFetch(
        'https://api.x.ai/v1/models',
        {
          headers: { Authorization: `Bearer ${key}` },
        },
        { serviceName: 'LLM role xAI model catalog' },
      );
      if (!res.ok) {
        logger.debug(`[XAiModelDiscovery] Live discovery returned status ${res.status}`);
        return [];
      }
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      const discovered: DiscoveredCatalogModel[] = [];
      for (const model of data.data || []) {
        const id = String(model.id || '').trim();
        if (!id) continue;
        const tier: DiscoveredCatalogModel['tier'] = modelHasAnyToken(id, ['mini', 'fast'])
          ? 'fast'
          : modelHasAnyToken(id, ['grok', 'reason'])
            ? 'strong'
            : 'balanced';
        discovered.push({
          provider: 'xai',
          model: id,
          family: 'xai',
          tier,
          aliases: [id.toLowerCase()],
        });
      }
      return discovered;
    } catch (error: unknown) {
      logger.debug('[XAiModelDiscovery] Live discovery failed; falling back to static/dynamic catalog', error);
      return [];
    }
  }
}

export class DeepSeekModelDiscoveryAdapter implements IProviderModelDiscoveryAdapter {
  public readonly providerId = 'deepseek';

  public hasCredentials(): boolean {
    return Boolean(String(process.env.DEEPSEEK_API_KEY || '').trim());
  }

  public async discoverModels(): Promise<DiscoveredCatalogModel[]> {
    const key = String(process.env.DEEPSEEK_API_KEY || '').trim();
    if (!key) return [];

    try {
      const res = await safeFetch(
        'https://api.deepseek.com/models',
        {
          headers: { Authorization: `Bearer ${key}` },
        },
        { serviceName: 'LLM role DeepSeek model catalog' },
      );
      if (!res.ok) {
        logger.debug(`[DeepSeekModelDiscovery] Live discovery returned status ${res.status}`);
        return [];
      }
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      const discovered: DiscoveredCatalogModel[] = [];
      for (const model of data.data || []) {
        const id = String(model.id || '').trim();
        if (!id) continue;
        const tier: DiscoveredCatalogModel['tier'] = modelHasAnyToken(id, ['reasoner', 'r1'])
          ? 'strong'
          : modelHasAnyToken(id, ['chat', 'coder'])
            ? 'balanced'
            : 'fast';
        discovered.push({
          provider: 'deepseek',
          model: id,
          family: 'deepseek',
          tier,
          aliases: [id.toLowerCase()],
        });
      }
      return discovered;
    } catch (error: unknown) {
      logger.debug('[DeepSeekModelDiscovery] Live discovery failed; falling back to static/dynamic catalog', error);
      return [];
    }
  }
}

export class ProviderModelDiscoveryRegistry {
  private readonly adapters: IProviderModelDiscoveryAdapter[];

  constructor(adapters?: IProviderModelDiscoveryAdapter[]) {
    this.adapters = adapters || [
      new GeminiModelDiscoveryAdapter(),
      new OpenAiModelDiscoveryAdapter(),
      new AnthropicModelDiscoveryAdapter(),
      new XAiModelDiscoveryAdapter(),
      new DeepSeekModelDiscoveryAdapter(),
    ];
  }

  public getAdapters(): readonly IProviderModelDiscoveryAdapter[] {
    return this.adapters;
  }

  public getAdapter(providerId: string): IProviderModelDiscoveryAdapter | undefined {
    const p = providerId.toLowerCase();
    return this.adapters.find(
      (a) => a.providerId === p || (a.aliases && a.aliases.some((alias) => alias.toLowerCase() === p)),
    );
  }

  public hasCredentials(providerId: string): boolean {
    const adapter = this.getAdapter(providerId);
    if (adapter) {
      return adapter.hasCredentials();
    }
    return true;
  }

  public async discoverAll(isProviderUsable: (name: string) => boolean): Promise<DiscoveredCatalogModel[]> {
    const results: DiscoveredCatalogModel[] = [];
    for (const adapter of this.adapters) {
      const isUsable =
        isProviderUsable(adapter.providerId) ||
        (adapter.aliases && adapter.aliases.some((alias) => isProviderUsable(alias)));
      if (!isUsable || !adapter.hasCredentials()) {
        continue;
      }
      const models = await adapter.discoverModels();
      results.push(...models);
    }
    return results;
  }
}

export const defaultModelDiscoveryRegistry = new ProviderModelDiscoveryRegistry();
