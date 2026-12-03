import { config, findModelForProvider } from '../../../../shared/config/index.js';
import { logger } from '../../../../logger.js';
import { ProviderFactory } from '../adapters/ProviderFactory.js';
import { defaultModelDiscoveryRegistry } from '../adapters/ProviderModelDiscoveryAdapters.js';
import { DynamicModelCatalogService } from '../../../../domain/providers/catalog/DynamicModelCatalogService.js';

export type CatalogModel = {
  provider: string;
  model: string;
  family: string;
  tier: 'fast' | 'balanced' | 'strong';
  aliases: string[];
};

function familyFromProviderId(providerId: string): string {
  if (providerId === 'openai') return 'gpt';
  if (providerId === 'anthropic') return 'claude';
  if (providerId === 'google' || providerId === 'google-vertex' || providerId === 'gemini') return 'gemini';
  return providerId;
}

function tierFromModelId(modelId: string): CatalogModel['tier'] {
  if (modelHasAnyToken(modelId, ['pro', 'ultra', 'exp', 'sonnet', 'opus', 'reasoner'])) return 'strong';
  if (modelHasAnyToken(modelId, ['flash', 'lite', 'mini', 'instant'])) return 'fast';
  return 'balanced';
}

function buildCatalogFromDynamicModels(): CatalogModel[] {
  try {
    const rows: CatalogModel[] = [];
    for (const provider of DynamicModelCatalogService.getAllProviders()) {
      const providerId = String(provider.id || '').toLowerCase();
      if (!providerId) continue;
      const family = familyFromProviderId(providerId);
      for (const modelId of Object.keys(provider.models || {})) {
        if (!modelId) continue;
        rows.push({
          provider: providerId,
          model: modelId,
          family,
          tier: tierFromModelId(modelId),
          aliases: [modelId.toLowerCase()],
        });
      }
    }
    return rows;
  } catch (error: unknown) {
    logger.warn('[LlmRoleCatalog] Dynamic model catalog unavailable; using config-backed models only.', error);
    return [];
  }
}

export class LlmRoleCatalogService {
  private liveExtras: CatalogModel[] = [];

  public listKnownModels(): CatalogModel[] {
    const fromConfig = this.configBackedModels();
    const fromDynamic = buildCatalogFromDynamicModels();
    const byKey = new Map<string, CatalogModel>();
    for (const entry of [...fromDynamic, ...fromConfig, ...this.liveExtras]) {
      byKey.set(`${entry.provider}::${entry.model}`, entry);
    }
    return Array.from(byKey.values());
  }

  public listUsableModels(isProviderUsable: (name: string) => boolean): CatalogModel[] {
    return this.listKnownModels().filter(
      (entry) => isProviderUsable(entry.provider) && this.hasProviderCredential(entry.provider),
    );
  }

  public hasProviderCredential(provider: string): boolean {
    const p = String(provider || '').toLowerCase();
    if (p === 'openrouter') {
      return Boolean(String(process.env.OPENROUTER_API_KEY || '').trim());
    }
    if (p === 'aigateway') {
      return true;
    }
    return defaultModelDiscoveryRegistry.hasCredentials(p);
  }

  public async refreshLiveModels(isProviderUsable: (name: string) => boolean): Promise<number> {
    const discovered = await defaultModelDiscoveryRegistry.discoverAll(isProviderUsable);
    this.liveExtras = discovered;
    return discovered.length;
  }

  public detectFamily(text: string): string | null {
    const t = this.norm(text);
    if (!t) return null;
    const tokens = splitModelText(t);
    if (hasAnyToken(tokens, ['gemini', 'gemma', 'google'])) return 'gemini';
    if (hasAnyToken(tokens, ['gpt', 'openai', 'chatgpt'])) return 'gpt';
    if (hasAnyToken(tokens, ['claude', 'anthropic'])) return 'claude';
    if (hasAnyToken(tokens, ['deepseek'])) return 'deepseek';
    if (hasAnyToken(tokens, ['grok', 'xai'])) return 'xai';
    if (hasAnyToken(tokens, ['openrouter'])) return 'openrouter';
    return null;
  }

  public resolveBinding(
    providerHint: string | null | undefined,
    modelHint: string | null | undefined,
    isProviderUsable: (name: string) => boolean,
    preferredTier: 'fast' | 'balanced' | 'strong' = 'balanced',
  ): {
    binding: { provider: string; model: string } | null;
    nearest: { provider: string; model: string } | null;
    exact: boolean;
  } {
    const usable = this.listUsableModels(isProviderUsable);
    if (usable.length === 0) {
      return { binding: null, nearest: null, exact: false };
    }

    const provider = ProviderFactory.normalizeProviderName(String(providerHint || '').trim());
    const modelRaw = String(modelHint || '').trim();
    const modelNorm = this.norm(modelRaw);
    const family = this.detectFamily(`${provider} ${modelRaw}`) || this.familyFromProvider(provider);

    if (modelNorm) {
      const inScope = (entry: CatalogModel) => {
        if (provider && entry.provider !== provider && entry.family !== family) return false;
        return true;
      };
      const exact = usable.find((entry) => {
        if (!inScope(entry)) return false;
        const entryNorm = this.norm(entry.model);
        return (
          entry.model.toLowerCase() === modelRaw.toLowerCase() ||
          entry.aliases.some((alias) => {
            const a = this.norm(alias);
            return a === modelNorm || (modelNorm.length >= 4 && (a.includes(modelNorm) || modelNorm.includes(a)));
          }) ||
          entryNorm === modelNorm ||
          (modelNorm.length >= 6 && entryNorm.includes(modelNorm))
        );
      });
      if (exact) {
        return {
          binding: { provider: exact.provider, model: exact.model },
          nearest: null,
          exact: true,
        };
      }

      const modelTokens = splitModelText(modelNorm);
      const shortTier = modelTokens.size <= 2;
      if (shortTier && hasAnyToken(modelTokens, ['flash', 'mini', 'haiku', 'fast', 'lite'])) {
        const pool = usable.filter(inScope);
        const pick = this.pickByTier(pool.length ? pool : usable, 'fast');
        if (pick) {
          return {
            binding: { provider: pick.provider, model: pick.model },
            nearest: null,
            exact: true,
          };
        }
      }
      if (shortTier && hasAnyToken(modelTokens, ['pro', 'sonnet', 'reasoner', 'opus', 'max'])) {
        const pool = usable.filter(inScope);
        const pick = this.pickByTier(pool.length ? pool : usable, 'strong');
        if (pick) {
          return {
            binding: { provider: pick.provider, model: pick.model },
            nearest: null,
            exact: true,
          };
        }
      }

      const nearest = this.nearestModel(usable, provider, family, modelNorm, preferredTier);
      return {
        binding: null,
        nearest: nearest ? { provider: nearest.provider, model: nearest.model } : null,
        exact: false,
      };
    }

    if (provider || family) {
      const pool = usable.filter((entry) => {
        if (provider && entry.provider === provider) return true;
        if (family && entry.family === family) return true;
        return false;
      });
      const pick = this.pickByTier(pool.length ? pool : usable, preferredTier);
      if (!pick) return { binding: null, nearest: null, exact: false };
      return {
        binding: { provider: pick.provider, model: pick.model },
        nearest: null,
        exact: Boolean(provider || family),
      };
    }

    const pick = this.pickByTier(usable, preferredTier);
    return pick
      ? { binding: { provider: pick.provider, model: pick.model }, nearest: null, exact: false }
      : { binding: null, nearest: null, exact: false };
  }

  public proposeDualRoles(isProviderUsable: (name: string) => boolean): {
    default: { provider: string; model: string } | null;
    strong: { provider: string; model: string } | null;
  } {
    const usable = this.listUsableModels(isProviderUsable);
    if (usable.length === 0) {
      return { default: null, strong: null };
    }

    const byFamily = new Map<string, CatalogModel[]>();
    for (const entry of usable) {
      const list = byFamily.get(entry.family) || [];
      list.push(entry);
      byFamily.set(entry.family, list);
    }

    for (const [, models] of byFamily) {
      if (models.length >= 2) {
        const fast = this.pickByTier(models, 'fast');
        const strong = this.pickByTier(models, 'strong') || this.pickByTier(models, 'balanced');
        if (fast && strong) {
          return {
            default: { provider: fast.provider, model: fast.model },
            strong: { provider: strong.provider, model: strong.model },
          };
        }
      }
    }

    const providers = Array.from(new Set(usable.map((entry) => entry.provider)));
    if (providers.length >= 2) {
      const a =
        this.pickByTier(
          usable.filter((e) => e.provider === providers[0]),
          'fast',
        ) || usable.find((e) => e.provider === providers[0])!;
      const b =
        this.pickByTier(
          usable.filter((e) => e.provider === providers[1]),
          'strong',
        ) || usable.find((e) => e.provider === providers[1])!;
      return {
        default: { provider: a.provider, model: a.model },
        strong: { provider: b.provider, model: b.model },
      };
    }

    const only = this.pickByTier(usable, 'balanced') || usable[0];
    return {
      default: { provider: only.provider, model: only.model },
      strong: { provider: only.provider, model: only.model },
    };
  }

  private configBackedModels(): CatalogModel[] {
    // Lookup-safe: providers without a configured conversational model are
    // skipped, not fatal. `getModelForProvider` throws for them, which would
    // make catalog construction fail for every unrelated provider.
    const rows: Array<[string, string | null, string, CatalogModel['tier']]> = [
      ['gemini', config.geminiModel || findModelForProvider('gemini'), 'gemini', 'fast'],
      ['gemini', config.graphResearchDeepModel || findModelForProvider('gemini', 'default'), 'gemini', 'strong'],
      ['openai', config.openaiModel || findModelForProvider('openai'), 'gpt', 'strong'],
      ['deepseek', config.deepseekModel || findModelForProvider('deepseek'), 'deepseek', 'balanced'],
      ['openrouter', config.openRouterModel || findModelForProvider('openrouter'), 'openrouter', 'balanced'],
      ['xai', config.xaiModel || findModelForProvider('xai'), 'xai', 'strong'],
      ['aigateway', config.AIGatewayModel || findModelForProvider('aigateway'), 'aigateway', 'balanced'],
    ];
    return rows
      .map(([provider, model, family, tier]) => [provider, String(model || '').trim(), family, tier] as const)
      .filter(([, model]) => model.length > 0 && model !== 'auto')
      .map(([provider, model, family, tier]) => ({
        provider,
        model,
        family,
        tier,
        aliases: [model.toLowerCase()],
      }));
  }

  private pickByTier(pool: CatalogModel[], tier: CatalogModel['tier']): CatalogModel | null {
    if (!pool.length) return null;
    const exact = pool.find((entry) => entry.tier === tier);
    if (exact) return exact;
    if (tier === 'strong') {
      return pool.find((entry) => entry.tier === 'balanced') || pool[pool.length - 1];
    }
    if (tier === 'fast') {
      return pool.find((entry) => entry.tier === 'balanced') || pool[0];
    }
    return pool[0];
  }

  private nearestModel(
    usable: CatalogModel[],
    provider: string,
    family: string | null,
    modelNorm: string,
    preferredTier: CatalogModel['tier'],
  ): CatalogModel | null {
    const pool = usable.filter((entry) => {
      if (provider && entry.provider === provider) return true;
      if (family && entry.family === family) return true;
      return !provider && !family;
    });
    const ranked = (pool.length ? pool : usable)
      .map((entry) => ({
        entry,
        score:
          this.similarity(modelNorm, this.norm(entry.model)) +
          Math.max(...entry.aliases.map((alias) => this.similarity(modelNorm, this.norm(alias)))),
      }))
      .sort((a, b) => b.score - a.score);
    if (ranked[0] && ranked[0].score >= 0.35) {
      return ranked[0].entry;
    }
    return this.pickByTier(pool.length ? pool : usable, preferredTier);
  }

  private similarity(a: string, b: string): number {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.includes(b) || b.includes(a)) return 0.8;
    const as = splitModelText(a);
    const bs = splitModelText(b);
    let inter = 0;
    for (const token of as) {
      if (bs.has(token)) inter += 1;
    }
    return inter / Math.max(as.size, bs.size, 1);
  }

  private familyFromProvider(provider: string): string | null {
    const p = String(provider || '').toLowerCase();
    if (!p) return null;
    if (p === 'openai') return 'gpt';
    if (p === 'anthropic') return 'claude';
    if (p === 'gemini' || p === 'google') return 'gemini';
    return p;
  }

  private norm(value: string): string {
    return String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replaceAll('\u0300', '')
      .replaceAll('\u0301', '')
      .replaceAll('\u0302', '')
      .replaceAll('\u0303', '')
      .replaceAll('\u0308', '')
      .split('')
      .map((char) => isModelTextChar(char) ? char : ' ')
      .join('')
      .trim();
  }
}

function modelHasAnyToken(value: string, candidates: string[]): boolean {
  return hasAnyToken(splitModelText(value), candidates);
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

function hasAnyToken(tokens: Set<string>, candidates: string[]): boolean {
  for (const candidate of candidates) {
    if (tokens.has(candidate)) {
      return true;
    }
  }
  return false;
}

function isModelTextChar(char: string): boolean {
  return (char >= 'a' && char <= 'z') || (char >= '0' && char <= '9') || char === '.';
}
