import { ZavorthProviderModelCatalogService } from "../../../../../domain/providers/application/services/ZavorthProviderModelCatalogService.js";
import type { ZavorthProviderModelCatalogSnapshot } from '../../../../../contracts/provider/ZavorthProviderModelCatalogContract.js';
import { ZAVORTH_PROVIDER_MODEL_CATALOGS } from '../../../../../services/providers/catalog/zavorthProviderCapabilityInventory.js';
import { updateProviderInZavorthYaml } from '../../../../../config/zavorthYaml.js';
import { logger } from '../../../../../logger.js';

export interface DesktopModelInfo {
  readonly model: string;
  readonly provider: string;
  readonly context_length: number;
  readonly max_tokens: number;
  readonly supports_vision: boolean;
  readonly supports_function_calling: boolean;
}

export interface DesktopModelOption {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  readonly contextLength: number;
  readonly reasoning: boolean;
  readonly vision: boolean;
}

export interface DesktopModelOptionsResult {
  readonly models: readonly DesktopModelOption[];
  readonly providers: readonly {
    readonly id: string;
    readonly name: string;
    readonly configured: boolean;
    readonly defaultModel: string;
  }[];
}

export class DesktopCatalogBridgeService {
  private readonly catalogService: ZavorthProviderModelCatalogService;

  constructor(catalogService?: ZavorthProviderModelCatalogService | null) {
    this.catalogService = catalogService || new ZavorthProviderModelCatalogService();
  }

  public async getModelInfo(): Promise<DesktopModelInfo> {
    try {
      const snapshot = await this.catalogService.buildSnapshot();
      const first = snapshot.providers.find((p) => p.catalogReady || p.liveReady) || snapshot.providers[0];

      return {
        model: snapshot.activeModel || first?.model || 'auto',
        provider: snapshot.activeProvider || first?.providerId || 'auto',
        context_length: 128000,
        max_tokens: 8192,
        supports_vision: true,
        supports_function_calling: true,
      };
    } catch {
      return {
        model: 'auto',
        provider: 'auto',
        context_length: 128000,
        max_tokens: 8192,
        supports_vision: true,
        supports_function_calling: true,
      };
    }
  }

  public async getModelOptions(): Promise<DesktopModelOptionsResult> {
    try {
      const snapshot: ZavorthProviderModelCatalogSnapshot = await this.catalogService.buildSnapshot();
      const models: DesktopModelOption[] = [];
      const providers: { id: string; name: string; configured: boolean; defaultModel: string }[] = [];

      for (const provider of snapshot.providers) {
        providers.push({
          id: provider.providerId,
          name: provider.providerName || provider.label,
          configured: provider.catalogReady || provider.liveReady,
          defaultModel: provider.model || (provider.modelSample[0] ?? 'auto'),
        });

        for (const m of provider.modelSample) {
          models.push({
            id: m,
            name: m,
            provider: provider.providerId,
            contextLength: 128000,
            reasoning: provider.capabilities.some((c) => c === 'reasoning'),
            vision: provider.capabilities.some((c) => c === 'vision') || provider.modalities.some((mod) => mod === 'image'),
          });
        }
      }

      return { models, providers };
    } catch (err: unknown) {
      logger.warn('[DesktopCatalogBridgeService] Failed to load model options:', err);
      return { models: [], providers: [] };
    }
  }

  public getRecommendedDefaultModel(provider: string): { provider: string; model: string; free_tier: boolean | null } {
    const cleanProvider = provider.trim().toLowerCase();
    const catalogMatch = ZAVORTH_PROVIDER_MODEL_CATALOGS.find(
      (c) => c.providerId.toLowerCase() === cleanProvider
    );

    const firstModel = catalogMatch?.models[0];
    const firstModelId = typeof firstModel === 'string' ? firstModel : firstModel?.id;

    return {
      provider: cleanProvider,
      model: firstModelId || 'auto',
      free_tier: null,
    };
  }

  public setGlobalModel(input: { provider: string; model: string }): { ok: boolean; provider: string; model: string } {
    try {
      updateProviderInZavorthYaml(input.provider, {
        defaultModel: input.model,
      });
      logger.info(`[DesktopCatalogBridgeService] Global model set to ${input.provider}/${input.model}`);
      return { ok: true, provider: input.provider, model: input.model };
    } catch (err: unknown) {
      logger.error('[DesktopCatalogBridgeService] Failed to update global model in YAML:', err);
      return { ok: false, provider: input.provider, model: input.model };
    }
  }
}
