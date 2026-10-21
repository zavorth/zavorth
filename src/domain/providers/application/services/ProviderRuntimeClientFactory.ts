import { sanitizedProviderFetch } from '../../../../security/SanitizedProviderFetch.js';
import type { ResolvedProviderRuntime } from './ModelSelectionService.js';
import type {
  ResilientRouteAttempt,
  ResilientRouteBudgetDecision,
} from '../../../../contracts/runtime/ProviderControlPlaneOpsPort.js';

type ProviderSecretStoreModule = typeof import('./ProviderSecretStore.js');
type ProviderConfigModule = typeof import('./ProviderConfigService.js');

/**
 * Lazy loader for the provider config store. Same reasoning as the secret
 * store loader: the file sits inside the ops bridge dependency graph, so the
 * dependency is resolved through the legacy `src/services` shim and never
 * routed back through the ops accessor (that would close a runtime cycle).
 */
function loadProviderConfigService(): ProviderConfigModule['ProviderConfigService'] {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new Error('Provider config store is unavailable: the services root could not be loaded in this process.');
  }
  return (dynamicRequire('../../../../services/ProviderConfigService.js') as ProviderConfigModule)
    .ProviderConfigService;
}

/**
 * Lazy loader for the local encrypted provider secret store. This file sits
 * inside the ops bridge dependency graph, so it must not route dependencies
 * back through the ops accessor (that would close a runtime module cycle),
 * and the store keeps being resolved through the legacy `src/services` shim so
 * existing test mocks of that path keep intercepting the singleton.
 */
function loadLocalEncryptedProviderSecretStore(): ProviderSecretStoreModule['LocalEncryptedProviderSecretStore'] {
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new Error('Provider secret store is unavailable: the services root could not be loaded in this process.');
  }
  return (dynamicRequire('../../../../services/ProviderSecretStore.js') as ProviderSecretStoreModule)
    .LocalEncryptedProviderSecretStore;
}

export interface SanitizedProviderInvocationRequest {
  messages: unknown[];
  stream?: boolean;
}

export interface ProviderInvocationResult {
  text: string;
  finishReason?: string;
  routingReceiptId?: string;
  routingAttempts?: ResilientRouteAttempt[];
  fallbackUsed?: boolean;
  budgetDecision?: ResilientRouteBudgetDecision;
  rawError?: never; // ensure raw error is never passed back
}

export interface ProviderRuntimeInvoker {
  invoke(request: SanitizedProviderInvocationRequest): Promise<ProviderInvocationResult>;
}

export class ProviderRuntimeClientFactory {
  private static instance: ProviderRuntimeClientFactory;

  private constructor() {}

  public static getInstance(): ProviderRuntimeClientFactory {
    if (!ProviderRuntimeClientFactory.instance) {
      ProviderRuntimeClientFactory.instance = new ProviderRuntimeClientFactory();
    }
    return ProviderRuntimeClientFactory.instance;
  }

  public async createInvoker(resolved: ResolvedProviderRuntime): Promise<ProviderRuntimeInvoker> {
    let rawKey: string | null = null;

    // Resolve the secret inside the backend boundary. The selection result
    // carries no credential material, so the vault reference is looked up
    // here, at the boundary that needs the key.
    const secretRef = await this.resolveSecretRef(resolved.providerId);
    if (secretRef) {
      const store = loadLocalEncryptedProviderSecretStore().getInstance();
      rawKey = await store.getSecret(secretRef);
    }

    // Return an opaque invoker that keeps the key safely in its closure
    return {
      invoke: async (request: SanitizedProviderInvocationRequest) => {
        try {
          return await this.executeSafeRequest(resolved, rawKey, request);
        } catch (error: unknown) {throw this.sanitizeError(error);
        }
      }
    };
  }

  private async resolveSecretRef(providerId: string): Promise<string | null> {
    if (!providerId) {
      return null;
    }
    const providers = await loadProviderConfigService().getInstance().getProviders();
    const provider = providers.find((candidate) => candidate.providerId === providerId);
    return provider?.secretRef ?? null;
  }

  private async executeSafeRequest(resolved: ResolvedProviderRuntime, apiKey: string | null, request: SanitizedProviderInvocationRequest): Promise<ProviderInvocationResult> {
    if (resolved.providerType === 'openai-compatible' || resolved.providerType === 'openai') {
      if (!apiKey && resolved.providerType === 'openai') {
        throw new Error('missing_key');
      }
    }

    const baseUrl = resolved.baseUrl;
    if (!baseUrl) {
      throw new Error('No base URL configured for this provider');
    }

    const model = resolved.modelId;
    if (!model) {
      throw new Error('No model specified for this provider');
    }

    const messages = (request.messages as Array<{ role: string; content: string }>) || [];

    const body = {
      model,
      messages,
      stream: false,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);

    try {
      const res = await sanitizedProviderFetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errorText = await res.text().catch(() => 'Unknown error');
        const err = new Error(`HTTP ${res.status}: ${errorText}`) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }

      const data = await res.json() as {
        choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };

      const choice = data.choices?.[0];

      return {
        text: choice?.message?.content ?? '',
        finishReason: choice?.finish_reason ?? 'stop',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private sanitizeError(error: unknown): Error {
    const message = error instanceof Error
      ? error.message
      : (error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : String(error || 'Unknown error'));

    if (message.includes('401') || message.includes('Unauthorized') || message.includes('invalid_api_key')) {
      return new Error('invalid_key');
    }
    if (message.includes('429') || message.includes('Too Many Requests')) {
      return new Error('rate_limited');
    }
    if (message.includes('timeout')) {
      return new Error('timeout');
    }
    if (message.includes('ECONNREFUSED') || message.includes('network')) {
      return new Error('network_error');
    }
    if (message.includes('missing_key')) {
      return new Error('missing_key');
    }

    // Default provider generic error
    return new Error('provider_error');
  }
}
