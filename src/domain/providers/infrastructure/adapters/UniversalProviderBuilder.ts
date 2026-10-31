/**
 * Single construction path for universal (HTTP protocol) providers.
 *
 * `ProviderFactory.buildSingleProvider` and every declarative provider
 * plugin build their runtime client through this module, so a declarative
 * plugin produces exactly the same adapter (default model chain, capability
 * resolution, unit prices, auth type) the factory would have built.
 */

import { type ProviderCatalogEntry } from '../../catalog/UniversalProviderCatalog.js';
import { providerCatalogRegistry } from '../../catalog/ProviderCatalogRegistry.js';
import { DynamicModelCatalogService } from '../../catalog/DynamicModelCatalogService.js';
import { ZavorthUniversalAdapter } from './ZavorthUniversalAdapter.js';
import type { AdapterConfig } from '../protocols/ProtocolAdapter.js';
import { resolveModelCapabilities, type ModelCapabilities } from '../protocols/ModelCapabilities.js';
import { resolveVisionSync } from '../catalog/ModelCapabilitiesSource.js';
import type { ProviderPluginCapabilities } from '../plugin/ProviderPluginSeam.js';
import { resolveImageInputMode } from '../vision/ImageInputRouter.js';
import { findModelForProvider } from '../../../../shared/config/sections/modelsConfig.js';
import '../protocols/index.js';

export type UniversalProviderBuildInput = {
  providerId: string;
  protocol: string;
  baseUrl: string;
  apiKey: string;
  requestedModelName?: string | null;
  declaredDefaultModel?: string | null;
  /** Metadata overrides (declarative plugins); omitted by the factory path. */
  pluginCapabilities?: ProviderPluginCapabilities;
  /** Explicit auth type override; falls back to the catalog entry. */
  authType?: string;
};

export function resolveCatalogBaseUrl(entry: ProviderCatalogEntry | undefined | null): string | undefined {
  if (!entry) {
    return undefined;
  }
  const dynamicProvider = DynamicModelCatalogService.getProvider(entry.id);
  if (dynamicProvider?.api) {
    return dynamicProvider.api;
  }
  return entry.baseUrl || undefined;
}

export function resolveProviderCapabilities(
  providerId: string,
  protocol: string,
  modelName: string | undefined,
  pluginCapabilities?: ProviderPluginCapabilities,
): { capabilities: ModelCapabilities; pluginVision: boolean | undefined } {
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

export function resolveProviderUnitPrices(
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

export function resolveUniversalDefaultModel(
  providerId: string,
  requestedModelName?: string | null,
  declaredDefaultModel?: string | null,
): string {
  const entry = providerCatalogRegistry.get(providerId);
  return (
    requestedModelName
    || declaredDefaultModel
    || entry?.defaultModel
    || findModelForProvider(providerId)
    || ''
  );
}

export function buildUniversalProvider(input: UniversalProviderBuildInput): ZavorthUniversalAdapter {
  const entry = providerCatalogRegistry.get(input.providerId);
  if (entry && !entry.runtimeSupported) {
    throw new Error(`Provider ${input.providerId} cannot be used as a chat model`);
  }

  const defaultModel = resolveUniversalDefaultModel(
    input.providerId,
    input.requestedModelName,
    input.declaredDefaultModel,
  );
  if (!defaultModel) {
    throw new Error(`Provider ${input.providerId} has no default model`);
  }

  const baseUrl = input.baseUrl || resolveCatalogBaseUrl(entry);
  if (!baseUrl) {
    throw new Error(`Provider ${input.providerId} has no configured base URL`);
  }

  const resolved = resolveProviderCapabilities(
    input.providerId,
    input.protocol,
    defaultModel,
    input.pluginCapabilities,
  );

  return new ZavorthUniversalAdapter({
    providerId: input.providerId,
    baseUrl,
    apiKey: input.apiKey,
    defaultModel,
    protocol: input.protocol as AdapterConfig['protocol'],
    modelCapabilities: resolved.capabilities,
    pluginVision: resolved.pluginVision,
    unitPrices: resolveProviderUnitPrices(input.providerId, defaultModel),
    authType: input.authType ?? entry?.authType,
    imageInputMode: resolveImageInputMode(process.env),
  });
}
