/**
 * Model Configuration
 *
 * Centralized model defaults and provider classifications.
 * All model defaults and provider classifications are configurable via environment variables.
 */

import { resolveEnvModelPin, selectModel } from '../../../domain/providers/infrastructure/selection/index.js';

export type LiveProviderFamily = string;

export interface LiveProviderDefaults {
  model: string;
}

function engineModelFor(family: string, task: string): string | null {
  const result = selectModel({ task, providerId: family, strategy: 'balanced' });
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
  const pin = resolveEnvModelPin(modelType, normalized, process.env, extraKeys);
  if (pin) {
    return pin;
  }
  const result = selectModel({
    task: modelType,
    providerId: normalized,
    strategy: 'cheapest',
    require: modelType === 'vision' ? { attachment: true } : undefined,
  });
  return result.winner?.modelId || 'auto';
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
  return { model: engineModelFor(normalized, 'default') || 'auto' };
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
