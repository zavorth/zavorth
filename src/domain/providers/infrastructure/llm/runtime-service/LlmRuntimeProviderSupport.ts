/**
 * LLM runtime provider support.
 *
 * Provider-name normalization, preferred/secondary selection resolution,
 * user-stack hop planning, provider chat option projection, model-attempt
 * planning and provider availability probing (plugin seam, AI-gateway health
 * snapshot, catalog and factory routes).
 */

import fs from 'fs';
import { config } from '../../../../../shared/config/index.js';
import { loadZavorthYaml } from '../../../../../shared/config/zavorthYaml.js';
import { logger } from '../../../../../logger.js';
import { normalizeEffort } from '../../adapters/reasoningEffortPayload.js';
import { resolveUserProviderSelection } from '../../../../ecosystem/application/UserSelectionResolver.js';
import {
  modelsForProvider,
  resolveUserStackProviderChain,
  type UserStackProviderHop,
} from '../UserStackProviderChain.js';
import { isProviderConfigured, resolveProviderDefaultModel } from '../../../../../domain/providers/catalog/UniversalProviderCatalog.js';
import { getProviderPlugin } from '../../plugin/ProviderPluginSeam.js';
import { ProviderFactory } from '../../adapters/ProviderFactory.js';
import { normalizeUrl } from '../LlmRuntimeAbortUtils.js';
import { orderProviderModelAttempts, type LlmRunOptions } from './LlmRuntimeContracts.js';
import type { ProviderChatOptions } from '../../../domain/ports/ILanguageModelProvider.js';

type AIGatewayHealthSnapshot = {
  ready?: boolean;
  running?: boolean;
  checkedAt?: string;
};

const AIGATEWAY_STATUS_MAX_AGE_MS = 10 * 60 * 1000;

const DEFAULT_FALLBACK_ORDER: string[] = [
  // User-configured only (config.echoLlmFallbackOrder / options.fallbackOrder). No product vendor chain.
];

export function normalizeLlmProviderName(name: string): string {
  return ProviderFactory.normalizeProviderName(name);
}

export function getLlmPreferredProviderName(preferredProviderName?: string): string {
  const preferred = String(preferredProviderName || config.llmProvider || '').trim();
  if (preferred) {
    return normalizeLlmProviderName(preferred);
  }
  // Late binding: the canonical selection source re-reads env and the
  // preference file on every call, so a provider chosen after module
  // import is still honored without rebuilding the runtime.
  const selection = resolveUserProviderSelection({});
  const fromSelection = String(selection.providerId || '').trim();
  if (!fromSelection) {
    throw new Error('No provider selected. Choose a provider with setup or `zavorth providers switch`.');
  }
  return normalizeLlmProviderName(fromSelection);
}

export function resolveLlmSecondaryModelId(_options?: LlmRunOptions): string | null {
  const selection = resolveUserProviderSelection({});
  const fromSelection = String(selection.secondaryModelId || '').trim();
  if (fromSelection) return fromSelection;
  const fromConfig = String((config as { secondaryModelId?: string }).secondaryModelId || '').trim();
  return fromConfig || null;
}

/**
 * User-stack hops: primary, secondary model, and user/option fallbacks.
 * Never injects product catalog providers.
 */
export function resolveLlmUserStackHops(
  options?: LlmRunOptions,
  fallbackAllowed = true,
  preferredProviderName?: string,
): UserStackProviderHop[] {
  let preferredProvider: string;
  try {
    preferredProvider = normalizeLlmProviderName(
      options?.providerName || getLlmPreferredProviderName(preferredProviderName),
    );
  } catch {
    preferredProvider = normalizeLlmProviderName(options?.providerName || '');
  }

  const hops = resolveUserStackProviderChain({
    requestedProviderName: preferredProvider || options?.providerName || null,
    requestedModelName: options?.modelName || null,
    optionFallbackOrder: fallbackAllowed ? (options?.fallbackOrder || null) : null,
    selection: resolveUserProviderSelection({
      requestedProviderId: preferredProvider || null,
    }),
    normalizeProviderName: (n) => normalizeLlmProviderName(n),
  });

  if (!fallbackAllowed) {
    return hops.slice(0, 1);
  }

  // If user has no selection fallbacks, still try DEFAULT_FALLBACK_ORDER only when
  // explicitly configured (empty by product policy).
  if (hops.length <= 1 && DEFAULT_FALLBACK_ORDER.length > 0 && preferredProvider) {
    for (const entry of DEFAULT_FALLBACK_ORDER) {
      const name = normalizeLlmProviderName(entry);
      if (name && name !== preferredProvider && !hops.some((h) => h.providerName === name)) {
        hops.push({
          providerName: name,
          modelName: null,
          source: 'options',
        });
      }
    }
  }

  if (hops.length === 0 && preferredProvider) {
    return [{
      providerName: preferredProvider,
      modelName: options?.modelName || null,
      source: 'request',
    }];
  }
  return hops;
}

export function resolveLlmModelAttemptsForProvider(
  hops: UserStackProviderHop[],
  providerName: string,
  primaryProviderName: string,
  requestModelName: string | null,
  resolvedDefaultModelName: string | null,
  secondaryModelId: string | null,
): Array<string | null> {
  return orderProviderModelAttempts({
    isPrimaryHop:
      normalizeLlmProviderName(providerName) === normalizeLlmProviderName(primaryProviderName),
    requestModelName,
    resolvedDefaultModelName,
    secondaryModelId,
    hopModels: modelsForProvider(
      hops,
      providerName,
      (n) => normalizeLlmProviderName(n),
    ),
  });
}

function resolvePersistedReasoningEffort(): ProviderChatOptions['reasoningEffort'] | undefined {
  try {
    const yamlCfg = loadZavorthYaml();
    const raw = yamlCfg.reasoning ?? yamlCfg.agent?.reasoningEffort;
    const normalized = normalizeEffort(raw);
    return normalized ?? undefined;
  } catch {
    return undefined;
  }
}

export function resolveLlmProviderChatOptions(
  providerName: string,
  primaryProviderName: string,
  options?: LlmRunOptions,
): ProviderChatOptions | undefined {
  const requestedModelName = String(options?.modelName || '').trim();
  let modelName = requestedModelName;

  // Never reuse a provider-specific model override on a different fallback provider.
  if (
    requestedModelName
    && normalizeLlmProviderName(providerName) !== normalizeLlmProviderName(primaryProviderName)
  ) {
    modelName = getLlmDefaultProviderModel(providerName);
  }

  if (!modelName) {
    modelName = getLlmDefaultProviderModel(providerName);
  }

  if (!modelName) {
    return undefined;
  }

  const effectiveReasoningEffort =
    (options?.reasoningEffort !== undefined
      ? normalizeEffort(options.reasoningEffort) ?? undefined
      : resolvePersistedReasoningEffort());

  return {
    modelName,
    ...(options?.providerNativeTools?.length ? { providerNativeTools: options.providerNativeTools } : {}),
    ...(options?.signal ? { signal: options.signal } : {}),
    ...(options?.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
    ...(effectiveReasoningEffort ? { reasoningEffort: effectiveReasoningEffort } : {}),
    ...(options?.maxTokens ? { maxTokens: options.maxTokens } : {}),
    ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
  };
}

export function getLlmDefaultProviderModel(providerName: string): string {
  const normalized = normalizeLlmProviderName(providerName);
  const resolved = resolveProviderDefaultModel(normalized);
  if (resolved) {
    return resolved;
  }
  return getLlmProviderFactoryDefaultModel(normalized);
}

function getLlmProviderFactoryDefaultModel(providerName: string): string {
  try {
    return ProviderFactory.resolveRuntimeTarget(providerName).modelName || '';
  } catch (error: unknown) {logger.warn('[Llm Runtime] operation failed', error); return ''; }
}

export function isLlmProviderAvailable(name: string): boolean {
  let normalized: string;
  try {
    normalized = normalizeLlmProviderName(name);
  } catch {
    return false;
  }
  if (normalized === 'aigateway') {
    return isLlmAIGatewayAvailable();
  }
  const plugin = getProviderPlugin(normalized);
  if (plugin) {
    // Plugins own their client and self-declare availability; the runtime
    // still owns policy and receipts.
    return plugin.isAvailable ? plugin.isAvailable() : true;
  }
  if (isProviderConfigured(normalized)) {
    return true;
  }
  return isLlmProviderFactoryRouteAvailable(normalized);
}

function isLlmProviderFactoryRouteAvailable(providerName: string): boolean {
  try {
    const target = ProviderFactory.resolveRuntimeTarget(providerName);
    if (!target.runtimeSupported) {
      return false;
    }
    if (target.adapterKind === 'local_openai_compatible') {
      return Boolean(target.baseUrl);
    }
    if (
      target.adapterKind === 'openai_compatible'
      || target.adapterKind === 'anthropic_compatible'
      || target.adapterKind === 'gateway'
    ) {
      return Boolean(target.baseUrl && target.apiKey);
    }
    return false;
  } catch (error: unknown) {logger.warn('[Llm Runtime] operation failed', error); return false; }
}

function isLlmAIGatewayAvailable(): boolean {
  const configuredBaseUrl = String(config.AIGatewayBaseUrl || '').trim();
  if (!configuredBaseUrl) {
    return false;
  }

  const localGatewayBaseUrl = String(config.zavorthAIGatewayGatewayBaseUrl || '').trim();
  if (!localGatewayBaseUrl || normalizeUrl(configuredBaseUrl) !== normalizeUrl(localGatewayBaseUrl)) {
    return true;
  }

  const snapshot = readLlmAIGatewayHealthSnapshot();
  if (!snapshot?.ready || !snapshot?.running) {
    return false;
  }

  const checkedAtMs = Date.parse(String(snapshot.checkedAt || ''));
  if (!Number.isFinite(checkedAtMs)) {
    return false;
  }

  return (Date.now() - checkedAtMs) <= AIGATEWAY_STATUS_MAX_AGE_MS;
}

function readLlmAIGatewayHealthSnapshot(): AIGatewayHealthSnapshot | null {
  try {
    const statusFile = String(config.AIGatewayGatewayStatusFile || '').trim();
    if (!statusFile || !fs.existsSync(statusFile)) {
      return null;
    }

    const raw = fs.readFileSync(statusFile, 'utf8');
    return JSON.parse(raw) as AIGatewayHealthSnapshot;
  } catch (error: unknown) {logger.warn('[Llm Runtime] JSON parse failed', error); return null; }
}

export function isLlmClaudeAgentSdkProvider(providerName: string): boolean {
  const normalized = normalizeLlmProviderName(providerName).replaceAll('_', '-');
  return normalized === 'claude-agent-sdk';
}
