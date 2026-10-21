import { type ProviderCatalogEntry } from '../../catalog/UniversalProviderCatalog.js';
import { ZavorthProviderFuzzyResolver, ProviderMatch } from '../../catalog/ZavorthProviderFuzzyResolver.js';
import { providerCatalogRegistry, type ProviderCatalogUpdate, type ProviderReadiness, type RegisteredProvider } from '../../catalog/ProviderCatalogRegistry.js';
import { DynamicModelCatalogService } from '../../catalog/DynamicModelCatalogService.js';
import { ZavorthUniversalAdapter } from './ZavorthUniversalAdapter.js';
import type { AdapterConfig } from '../protocols/ProtocolAdapter.js';
import { resolveModelCapabilities, type ModelCapabilities } from '../protocols/ModelCapabilities.js';
import { resolveVisionSync } from '../catalog/ModelCapabilitiesSource.js';
import type { ILlmProvider } from '../../domain/ports/ILanguageModelProvider.js';
import { wrapLlmProviderWithEgressGuard } from '../../../../security/LlmEgressGuard.js';
import { EmulatedToolCallingProviderDecorator } from './EmulatedToolCallingProviderDecorator.js';
import { getProviderPlugin } from '../plugin/ProviderPluginSeam.js';
import { resolveImageInputMode } from '../vision/ImageInputRouter.js';
import { getModelForProvider } from '../../../../config/sections/modelsConfig.js';
import { ProviderCredentialResolver } from '../../application/services/ProviderCredentialResolver.js';
import '../protocols/index.js';

export interface RuntimeTarget {
  providerName: string;
  modelName?: string;
  runtimeSupported: boolean;
  adapterKind?: ProviderCatalogEntry['protocol'] | 'anthropic_compatible' | 'gateway' | 'local_openai_compatible' | 'bespoke';
  apiKey?: string;
  baseUrl?: string;
  explanation?: string[];
}

export type ProviderFactoryRuntimeTarget = RuntimeTarget & {
  firstClassProvider?: boolean;
  genericCompatible?: boolean;
  explanation?: string[];
};

export interface ProviderFactoryRouteInput {
  selectedId?: string;
  q?: string | null;
  providerName?: string;
  providerId?: string;
  routeId?: string;
  providerLabel?: string;
  routeKind?: string;
  credentialRef?: string;
  modelName?: string;
  modelLabel?: string;
  familyId?: string;
  credentialKind?: string;
  catalogSource?: string;
  readiness?: string;
  ready?: boolean;
  fallbackRouteIds?: string[];
  fallbackOrder?: string[];
  capabilities?: string[];
  modalities?: string[];
  limitations?: string[];
  baseUrlRef?: string | null;
}

export interface ProviderFactoryCreateInput extends ProviderFactoryRouteInput {
  baseUrl?: string;
  apiKey?: string;
}

export type ProviderFactoryCustomRegistration = {
  id: string;
  name: string;
  baseUrl: string;
  apiKeyEnv: string;
  /** Vault reference of the provider credential (the durable pointer). */
  secretRef?: string | null;
  defaultModel?: string | null;
  models?: string[];
};

export function providerFactoryInputName(input: string | ProviderFactoryCreateInput): string {
  if (typeof input === 'string') return input;
  return input.providerName || input.providerId || input.routeId || input.providerLabel || '';
}

export class ProviderFactory {
  private static resolver = new ZavorthProviderFuzzyResolver(() => providerCatalogRegistry.getAll());
  private static cache: Map<string, ILlmProvider> = new Map<string, ILlmProvider>();

  private static readonly DEFAULT_PROVIDER_ENV_KEYS = [
    'ZAVORTH_DEFAULT_PROVIDER',
    'LLM_PROVIDER',
    'ZAVORTH_LLM_PROVIDER',
  ];

  static registerCustomProvider(registration: ProviderFactoryCustomRegistration): void {
    const entry = providerCatalogRegistry.register(registration);
    if (entry) {
      ProviderFactory.resolver.reindex();
      ProviderFactory.clearCache();
    }
  }

  static registerEphemeralCustomProvider(registration: ProviderFactoryCustomRegistration): boolean {
    const entry = providerCatalogRegistry.registerEphemeralCustom(registration);
    if (!entry) {
      return false;
    }
    ProviderFactory.resolver.reindex();
    ProviderFactory.clearCache();
    return true;
  }

  static updateCustomProvider(id: string, patch: ProviderCatalogUpdate): ProviderFactoryCustomRegistration | null {
    const entry = providerCatalogRegistry.update(id, patch);
    if (!entry) {
      return null;
    }
    ProviderFactory.resolver.reindex();
    ProviderFactory.clearCache();
    return ProviderFactory.toCustomRegistration(entry);
  }

  static unregisterCustomProvider(id: string): boolean {
    const removed = providerCatalogRegistry.unregister(id);
    if (removed) {
      ProviderFactory.resolver.reindex();
      ProviderFactory.clearCache();
    }
    return removed;
  }

  static getCustomProviderReadiness(id: string): ProviderReadiness | null {
    return providerCatalogRegistry.readiness(id);
  }

  static listCustomProviders(): ProviderFactoryCustomRegistration[] {
    return providerCatalogRegistry.getCustomProviders().map(ProviderFactory.toCustomRegistration);
  }

  private static toCustomRegistration(entry: RegisteredProvider): ProviderFactoryCustomRegistration {
    return {
      id: entry.id,
      name: entry.name,
      baseUrl: entry.baseUrl || '',
      apiKeyEnv: entry.apiKeyEnv || entry.envKey || '',
      secretRef: entry.secretRef || null,
      defaultModel: entry.defaultModel || null,
      models: entry.models?.length ? entry.models : undefined,
    };
  }

  static create(input?: string | ProviderFactoryCreateInput): ILlmProvider {
    const target = this.resolveRuntimeTarget(this.resolveDefaultInput(input));
    const cached = this.cache.get(target.providerName);
    if (cached) return cached;
    const plugin = getProviderPlugin(target.providerName);
    let provider: ILlmProvider;
    if (plugin) {
      provider = plugin.createProvider({
        baseUrl: target.baseUrl || plugin.metadata.baseUrl || null,
        credentialEnv: plugin.metadata.credentialEnv,
      });
    } else {
      provider = this.buildSingleProvider(target);
    }
    const guarded = wrapLlmProviderWithEgressGuard(provider);
    const decorated = new EmulatedToolCallingProviderDecorator(guarded, {
      providerType: target.providerName,
      protocolFamily: providerCatalogRegistry.get(target.providerName)?.protocol,
      compressContext: process.env.ZAVORTH_COMPRESS_CONTEXT === '1',
      modelResolver: (modelName?: string) => DynamicModelCatalogService.getModel(modelName || '', target.providerName),
    });
    this.cache.set(target.providerName, decorated);
    return decorated;
  }

  private static resolveDefaultInput(input?: string | ProviderFactoryCreateInput): string | ProviderFactoryCreateInput {
    if (typeof input === 'string') {
      const name = input.trim();
      if (name && name !== 'default') return input;
    } else if (input) {
      const name = providerFactoryInputName(input).trim();
      if (name && name !== 'default') return input;
    }
    for (const key of this.DEFAULT_PROVIDER_ENV_KEYS) {
      const value = process.env[key]?.trim();
      if (value) {
        const entry = providerCatalogRegistry.get(value.toLowerCase());
        if (entry?.custom) {
          return {
            providerName: entry.id,
            routeKind: 'custom_compatible',
            baseUrl: entry.baseUrl || '',
            apiKey: ProviderCredentialResolver.resolve({
              secretRef: entry.secretRef,
              envKey: entry.apiKeyEnv,
            }),
            modelName: entry.defaultModel || undefined,
          };
        }
        return value;
      }
    }
    throw new Error(
      'No provider specified: set ZAVORTH_DEFAULT_PROVIDER (or LLM_PROVIDER / ZAVORTH_LLM_PROVIDER) or pass an explicit provider name.',
    );
  }

  static clearCache(): void {
    this.cache.clear();
  }

  static normalizeProviderName(input: string): string {
    const raw = String(input ?? '');
    if (!raw.trim()) {
      return '';
    }
    const match = this.resolver.resolveProviderInput(raw);
    if (!match.provider) {
      throw new Error(`Provider not registered: ${input}`);
    }
    return match.provider.id;
  }

  private static formatUnknownProviderMessage(input: string, match: ProviderMatch): string {
    const base = `Provider not registered: ${input}`;
    if (match.suggestions?.length) {
      return `${base}. Did you mean: ${match.suggestions.map((s) => s.id).join(', ')}?`;
    }
    return `${base}.`;
  }

  static resolveRuntimeTarget(input: string | ProviderFactoryCreateInput): ProviderFactoryRuntimeTarget {
    const inputObj = typeof input === 'string' ? null : input;
    const hasCustomBaseUrl = inputObj?.baseUrl && typeof inputObj.baseUrl === 'string';
    const providerNameFromInput = inputObj?.providerName || inputObj?.providerId || inputObj?.routeId;
    const isCustomCompatible = hasCustomBaseUrl && providerNameFromInput &&
      !providerCatalogRegistry.knownKeys().has(providerNameFromInput.toLowerCase());

    if (inputObj && (inputObj.routeKind === 'custom_compatible' || isCustomCompatible)) {
      const providerName = inputObj.providerName || inputObj.providerId || inputObj.routeId || 'openai-compatible';
      return {
        providerName,
        modelName: inputObj.modelName,
        runtimeSupported: true,
        adapterKind: 'openai_compatible',
        apiKey: inputObj?.apiKey !== undefined ? inputObj.apiKey : process.env[inputObj.credentialRef || 'OPENAI_API_KEY'],
        baseUrl: inputObj.baseUrl,
        firstClassProvider: false,
        genericCompatible: true,
      };
    }

    let inputName = providerFactoryInputName(input);
    if (inputName.toLowerCase() === 'google' || inputName.toLowerCase().startsWith('google/')) {
      inputName = inputName.toLowerCase() === 'google' ? 'gemini' : `gemini/${inputName.slice(7)}`;
    }
    if (inputName.toLowerCase() === 'anthropic' || inputName.toLowerCase().startsWith('anthropic/')) {
      inputName = inputName.toLowerCase() === 'anthropic' ? 'anthropic-direct' : `anthropic-direct/${inputName.slice(10)}`;
    }
    const match = this.resolver.resolveProviderInput(inputName);
    if (match.matchKind === 'not_found' || !match.provider) {
      throw new Error(this.formatUnknownProviderMessage(inputName, match));
    }
    const provider = match.provider;

    if (provider.custom) {
      const modelName = match.requestedModel || provider.defaultModel || undefined;
      return {
        providerName: provider.id,
        modelName,
        runtimeSupported: true,
        adapterKind: 'openai_compatible',
        apiKey: inputObj?.apiKey !== undefined
          ? inputObj.apiKey
          : ProviderCredentialResolver.resolve({
            secretRef: provider.secretRef,
            envKey: provider.apiKeyEnv,
          }),
        baseUrl: inputObj?.baseUrl || provider.baseUrl || '',
        firstClassProvider: false,
        genericCompatible: true,
        explanation: match.explanation,
      };
    }

    const isFirstClass = provider.runtimeSupported;
    const adapterKind = isFirstClass && provider.id !== 'ollama' ? (provider.openaiCompatible ? 'openai_compatible' : 'bespoke') : provider.protocol;

    const dynamicProvider = DynamicModelCatalogService.getProvider(provider.id);
    const envKey = dynamicProvider?.env?.[0] || provider.envKey;
    const apiKey = (envKey ? process.env[envKey] : undefined) || process.env[provider.envKey];

    return {
      providerName: provider.id,
      modelName: match.requestedModel,
      runtimeSupported: provider.runtimeSupported,
      adapterKind,
      apiKey,
      baseUrl: this.getBaseUrl(provider),
      firstClassProvider: isFirstClass,
      explanation: match.explanation,
      genericCompatible: !isFirstClass,
    };
  }

  private static resolveCapabilities(
    providerId: string,
    protocol: string,
    modelName: string | undefined,
  ): { capabilities: ModelCapabilities; pluginVision: boolean | undefined } {
    const pluginCapabilities = getProviderPlugin(providerId)?.metadata.capabilities;
    const model = modelName
      ? DynamicModelCatalogService.getModel(modelName, providerId)
      : null;
    const variants = modelName
      ? DynamicModelCatalogService.getModelVariants(modelName, providerId)
          .map((variant) => variant.effort)
          .filter((effort): effort is string => typeof effort === 'string')
      : [];
    const vision = resolveVisionSync({
      providerId,
      modelId: modelName,
      protocol,
      pluginVision: pluginCapabilities?.vision,
    });
    return {
      capabilities: resolveModelCapabilities({
        protocol,
        resolvedVision: vision.vision,
        pluginVisionToolMessages: pluginCapabilities?.visionToolMessages,
        pluginPromptCaching: pluginCapabilities?.promptCaching,
        modelTemperatureSupported: model?.temperature,
        modelReasoningSupported: model?.reasoning,
        modelReasoningEfforts: variants,
      }),
      pluginVision: pluginCapabilities?.vision,
    };
  }

  private static resolveUnitPrices(
    providerId: string,
    modelName: string | undefined,
  ): { inputPerMillionUsd?: number; outputPerMillionUsd?: number } | undefined {
    if (!modelName) {
      return undefined;
    }
    const cost = DynamicModelCatalogService.getModel(modelName, providerId)?.cost;
    if (!cost) {
      return undefined;
    }
    const prices: { inputPerMillionUsd?: number; outputPerMillionUsd?: number } = {};
    if (typeof cost.input === 'number') {
      prices.inputPerMillionUsd = cost.input;
    }
    if (typeof cost.output === 'number') {
      prices.outputPerMillionUsd = cost.output;
    }
    return Object.keys(prices).length > 0 ? prices : undefined;
  }

  static buildSingleProvider(target: ProviderFactoryRuntimeTarget): ZavorthUniversalAdapter {
    if (target.genericCompatible && target.adapterKind === 'openai_compatible') {
      const entry = providerCatalogRegistry.get(target.providerName);
      if (entry && !entry.runtimeSupported) {
        throw new Error(`Provider ${target.providerName} cannot be used as a chat model`);
      }
      if (!target.baseUrl) {
        throw new Error(`Provider ${target.providerName} requires an explicit base URL`);
      }
      if (!target.modelName) {
        throw new Error(`Provider ${target.providerName} requires an explicit default model`);
      }
      const resolved = this.resolveCapabilities(
        target.providerName,
        'openai_compatible',
        target.modelName,
      );
      return new ZavorthUniversalAdapter({
        providerId: target.providerName,
        baseUrl: target.baseUrl,
        apiKey: target.apiKey || '',
        defaultModel: target.modelName,
        protocol: 'openai_compatible',
        modelCapabilities: resolved.capabilities,
        pluginVision: resolved.pluginVision,
        unitPrices: this.resolveUnitPrices(target.providerName, target.modelName),
        authType: providerCatalogRegistry.get(target.providerName)?.authType,
        imageInputMode: resolveImageInputMode(process.env),
      });
    }

    const entry = providerCatalogRegistry.get(target.providerName);
    if (!entry) {
      throw new Error(`Provider ${target.providerName} not registered`);
    }
    if (!entry.runtimeSupported) {
      throw new Error(`Provider ${target.providerName} cannot be used as a chat model`);
    }
    const defaultModel = target.modelName || entry.defaultModel || getModelForProvider(entry.id);
    if (!defaultModel) {
      throw new Error(`Provider ${target.providerName} has no default model`);
    }

    const dynamicProvider = DynamicModelCatalogService.getProvider(entry.id);
    const envKey = dynamicProvider?.env?.[0] || entry.envKey;
    const apiKey = target.apiKey || (envKey ? process.env[envKey] : '') || process.env[entry.envKey] || '';
    const baseUrl = target.baseUrl || this.getBaseUrl(entry);
    if (!baseUrl) {
      throw new Error(`Provider ${target.providerName} has no configured base URL`);
    }

    const resolved = this.resolveCapabilities(
      entry.id,
      entry.protocol,
      defaultModel,
    );
    return new ZavorthUniversalAdapter({
      providerId: entry.id,
      baseUrl,
      apiKey,
      defaultModel,
      protocol: entry.protocol as AdapterConfig['protocol'],
      modelCapabilities: resolved.capabilities,
      pluginVision: resolved.pluginVision,
      unitPrices: this.resolveUnitPrices(entry.id, defaultModel),
      authType: entry.authType,
      imageInputMode: resolveImageInputMode(process.env),
    });
  }

  private static getBaseUrl(entry: ProviderCatalogEntry): string | undefined {
    const dynamicProvider = DynamicModelCatalogService.getProvider(entry.id);
    if (dynamicProvider?.api) {
      return dynamicProvider.api;
    }
    return entry.baseUrl || undefined;
  }
}