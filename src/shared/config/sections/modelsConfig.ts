/**
 * Model Configuration
 *
 * Centralized model defaults and provider classifications.
 * All model defaults and provider classifications are configurable via environment variables.
 */

import { resolveEnvModelPin } from '../../../providers/selection/index.js';
import {
  resolveDeclaredDefaultModel,
  type DeclaredModelKind,
} from '../../../domain/providers/catalog/ProviderDeclaredDefaults.js';

export type LiveProviderFamily = string;

export interface LiveProviderDefaults {
  model: string;
}

/**
 * Raised when no model is explicitly pinned or declared for a provider.
 * There is deliberately no automatic model selection: callers must either
 * configure a model or surface this error to the operator.
 */
export class ProviderModelRequiredError extends Error {
  public readonly code = 'MODEL_REQUIRED';
  public readonly providerId: string;
  public readonly modelKind: DeclaredModelKind;

  public constructor(providerId: string, modelKind: DeclaredModelKind) {
    super(
      `Provider '${providerId}' has no model configured for '${modelKind}'. ` +
      'Declare a model in the provider selection (for example "provider/model") or in the provider manifest.',
    );
    this.name = 'ProviderModelRequiredError';
    this.providerId = providerId;
    this.modelKind = modelKind;
  }
}

function toDeclaredModelKind(
  modelType: 'default' | 'transcription' | 'voice' | 'vision',
): DeclaredModelKind {
  switch (modelType) {
    case 'transcription':
      return 'transcription';
    case 'voice':
      return 'speech';
    case 'vision':
    case 'default':
      return 'text';
  }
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
  const pin = resolveEnvModelPin(modelType, normalized, process.env, extraKeys);
  if (pin) {
    return pin;
  }

  const declared = resolveDeclaredDefaultModel(normalized, toDeclaredModelKind(modelType));
  if (declared) {
    return declared;
  }

  throw new ProviderModelRequiredError(normalized, toDeclaredModelKind(modelType));
}

/**
 * Configured model of a provider, or null when none is declared.
 *
 * The selection path uses `getModelForProvider`, which fails loud when a
 * provider has no model: a request must not silently run against a guessed
 * model. Declarative surfaces (plugin manifests, catalog descriptors) need
 * the opposite: they declare a fallback and must load without a configured
 * workspace.
 */
export function findModelForProvider(
  providerId: string,
  modelType: 'default' | 'transcription' | 'voice' | 'vision' = 'default',
): string | null {
  const normalized = providerId.toLowerCase().trim();
  const extraKeys = modelType === 'voice' && normalized === 'openai' ? ['OPENAI_TTS_MODEL'] : [];
  const pin = resolveEnvModelPin(modelType, normalized, process.env, extraKeys);
  if (pin) {
    return pin;
  }
  return resolveDeclaredDefaultModel(normalized, toDeclaredModelKind(modelType));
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

  const declared = resolveDeclaredDefaultModel(normalized, 'text');
  if (declared) {
    return { model: declared };
  }

  throw new ProviderModelRequiredError(normalized, 'text');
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
