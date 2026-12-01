/**
 * Model Configuration
 *
 * Centralized model defaults and provider classifications.
 * All model defaults and provider classifications are configurable via environment variables.
 */

import { resolveEnvModelPin, selectModel } from '../../../domain/providers/infrastructure/selection/index.js';
import { CORE_PROVIDER_INTEGRATION_MANIFESTS } from '../../../domain/providers/catalog/manifests/coreProviders.js';

export type LiveProviderFamily = string;

export interface LiveProviderDefaults {
  model: string;
}

export class ProviderModelRequiredError extends Error {
  public readonly code = 'MODEL_REQUIRED';
  public readonly providerId: string;

  constructor(providerId: string) {
    super(`No conversational model is configured for provider "${providerId}".`);
    this.name = 'ProviderModelRequiredError';
    this.providerId = providerId;
  }
}

function normalizeProviderToken(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

function readExplicitOperatorModel(providerId: string): string | null {
  const normalized = normalizeProviderToken(providerId);
  if (!normalized) return null;

  const configuredProvider = ['LLM_PROVIDER', 'ZAVORTH_PROVIDER', 'ZAVORTH_LLM_PROVIDER']
    .map((key) => normalizeProviderToken(process.env[key]))
    .find(Boolean);
  if (!configuredProvider || configuredProvider !== normalized) return null;

  return ['ZAVORTH_MODEL_ID', 'ZAVORTH_MODEL']
    .map((key) => String(process.env[key] ?? '').trim())
    .find(Boolean) ?? null;
}

function providerManifestDefaultModel(providerId: string): string | null {
  const normalized = normalizeProviderToken(providerId);
  if (!normalized) return null;

  for (const manifest of CORE_PROVIDER_INTEGRATION_MANIFESTS) {
    const aliases = [
      manifest.providerId,
      manifest.providerName,
      ...(manifest.aliases ?? []),
    ].map(normalizeProviderToken);
    if (!aliases.includes(normalized)) continue;

    for (const family of manifest.families) {
      if (family.providerIds.map(normalizeProviderToken).includes(normalized) && family.defaultModelName) {
        return family.defaultModelName;
      }
    }

    for (const route of manifest.routes) {
      const routeAliases = [route.providerId, route.providerName, ...(route.aliases ?? [])].map(normalizeProviderToken);
      if (!routeAliases.includes(normalized)) continue;
      const routeModels = route.models ?? [];
      const primaryModel = routeModels.find((model) => model.primary) ?? routeModels[0];
      if (primaryModel?.modelId) {
        return primaryModel.modelId;
      }
    }
  }

  return null;
}

function engineModelFor(family: string, task: string): string | null {
  const toolCapable = selectModel({
    task,
    providerId: family,
    strategy: 'balanced',
    require: { outputText: true, minContextLength: 1, toolCall: true },
  });
  if (toolCapable.winner?.modelId) {
    return toolCapable.winner.modelId;
  }
  const result = selectModel({
    task,
    providerId: family,
    strategy: 'balanced',
    require: { outputText: true, minContextLength: 1 },
  });
  return result.winner?.modelId ?? null;
}

/**
 * First-class provider identifiers
 * Can be extended via ZAVORTH_FIRST_CLASS_PROVIDERS env (comma-separated)
 */
export function getFirstClassProviders(): Set<string> {
  const defaults = [
    'gemini',
    'deepseek',
    'openai',
    'minimax',
    'aigateway',
    'qwen',
    'puter',
    'openrouter',
    'opencode',
    'ollama',
  ];
  const extra = process.env.ZAVORTH_FIRST_CLASS_PROVIDERS?.split(',').map(s => s.trim().toLowerCase()).filter(Boolean) || [];
  return new Set([...defaults, ...extra]);
}

/**
 * Anthropic-compatible route identifiers
 * Can be extended via ZAVORTH_ANTHROPIC_ROUTE_IDS env (comma-separated)
 */
export function getAnthropicRouteIds(): Set<string> {
  const defaults = [
    'anthropic',
    'claude',
    'anthropic-direct',
    'anthropic-vertex',
    'bedrock-claude',
    'anthropic-compatible',
    'anthropic_compatible',
  ];
  const extra = process.env.ZAVORTH_ANTHROPIC_ROUTE_IDS?.split(',').map(s => s.trim().toLowerCase()).filter(Boolean) || [];
  return new Set([...defaults, ...extra]);
}

/**
 * OpenAI-compatible route identifiers
 * Can be extended via ZAVORTH_OPENAI_COMPATIBLE_ROUTE_IDS env (comma-separated)
 */
export function getOpenAiCompatibleRouteIds(): Set<string> {
  const defaults = [
    'openai-compatible',
    'openai_compatible',
    'custom_compatible',
    'custom-compatible',
    'gateway',
  ];
  const extra = process.env.ZAVORTH_OPENAI_COMPATIBLE_ROUTE_IDS?.split(',').map(s => s.trim().toLowerCase()).filter(Boolean) || [];
  return new Set([...defaults, ...extra]);
}

export function getModelForProvider(providerId: string, modelType: 'default' | 'transcription' | 'voice' | 'vision' = 'default'): string {
  const normalized = providerId.toLowerCase().trim();
  const extraKeys = modelType === 'voice' && normalized === 'openai' ? ['OPENAI_TTS_MODEL'] : [];
  const explicitOperatorModel = modelType === 'default' ? readExplicitOperatorModel(normalized) : null;
  const pin = explicitOperatorModel
    ?? resolveEnvModelPin(modelType, normalized, process.env, extraKeys);
  if (pin) {
    return pin;
  }

  const manifestDefault = providerManifestDefaultModel(normalized);
  if (manifestDefault) {
    return manifestDefault;
  }

  const result = selectModel({
    task: modelType,
    providerId: normalized,
    strategy: 'cheapest',
    require: modelType === 'vision' ? { attachment: true } : undefined,
  });
  if (!result.winner?.modelId) {
    throw new ProviderModelRequiredError(normalized);
  }
  return result.winner.modelId;
}

export function findModelForProvider(providerId: string, modelType: 'default' | 'transcription' | 'voice' | 'vision' = 'default'): string | null {
  try {
    return getModelForProvider(providerId, modelType);
  } catch (error) {
    if (error instanceof ProviderModelRequiredError) {
      return null;
    }
    throw error;
  }
}

export function getLiveProviderDefaults(family: string): LiveProviderDefaults {
  const normalized = String(family || '').trim().toLowerCase();
  const upper = normalized.toUpperCase();
  const pin = resolveEnvModelPin('default', normalized, process.env, [
    `ZAVORTH_LIVE_${upper}_MODEL`,
  ]);
  if (pin) {
    return { model: pin };
  }
  const manifestDefault = providerManifestDefaultModel(normalized);
  if (manifestDefault) {
    return { model: manifestDefault };
  }
  const selected = engineModelFor(normalized, 'default');
  if (!selected) {
    throw new ProviderModelRequiredError(normalized);
  }
  return { model: selected };
}

export function getFirstClassProvidersSet(): Set<string> {
  return getFirstClassProviders();
}

export function getAnthropicRouteIdsSet(): Set<string> {
  return getAnthropicRouteIds();
}

export function getOpenAiCompatibleRouteIdsSet(): Set<string> {
  return getOpenAiCompatibleRouteIds();
}
