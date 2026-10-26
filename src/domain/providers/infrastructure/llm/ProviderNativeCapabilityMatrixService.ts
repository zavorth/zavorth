import type { ProviderNativeToolRequest } from '../../domain/ports/ILanguageModelProvider.js';
import { providerCatalogRegistry } from '../../../../domain/providers/catalog/ProviderCatalogRegistry.js';
import {
  PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
  type ProviderNativeCapability,
  type ProviderNativeCapabilityDecision,
  type ProviderNativeCapabilityEntry,
  type ProviderNativeCapabilityPolicy,
  type ProviderNativeExecutionMode,
  type ProviderNativeFallbackAssessment,
} from '../../../../contracts/provider/ProviderNativeCapabilityContract.js';
import {
  ProviderNativeCapabilityAdapterRegistry,
  type IProviderNativeCapabilityAdapter,
} from './adapters/ProviderNativeCapabilityAdapter.js';
import { GeminiNativeCapabilityAdapter } from './adapters/GeminiNativeCapabilityAdapter.js';
import { GrokNativeCapabilityAdapter } from './adapters/GrokNativeCapabilityAdapter.js';
import { TokenStreamingNativeCapabilityAdapter } from './adapters/TokenStreamingNativeCapabilityAdapter.js';
import { ZavorthFallbackSearchAdapter } from './adapters/ZavorthFallbackSearchAdapter.js';
import { GenericFallbackCapabilityAdapter } from './adapters/GenericFallbackCapabilityAdapter.js';

/** Startup aliases and adapters are supplied by composition; nothing is hardcoded here. */
export type ProviderNativeCapabilityMatrixOptions = {
  readonly familyAliases?: Readonly<Record<string, string>>;
  readonly adapters?: readonly IProviderNativeCapabilityAdapter[];
  readonly fallbackAdapter?: IProviderNativeCapabilityAdapter;
};

export class ProviderNativeCapabilityMatrixService {
  private readonly adapterRegistry = new ProviderNativeCapabilityAdapterRegistry();

  constructor(options: ProviderNativeCapabilityMatrixOptions = {}) {
    const adapters = options.adapters ?? [
      new TokenStreamingNativeCapabilityAdapter(),
      new GeminiNativeCapabilityAdapter(),
      new GrokNativeCapabilityAdapter(),
      new ZavorthFallbackSearchAdapter(),
    ];
    for (const adapter of adapters) {
      this.adapterRegistry.register(adapter);
    }
    this.adapterRegistry.registerFallback(options.fallbackAdapter ?? new GenericFallbackCapabilityAdapter());

    for (const [alias, family] of Object.entries(options.familyAliases ?? {})) {
      this.adapterRegistry.registerAlias(alias, family);
    }
  }

  public registerAdapter(adapter: IProviderNativeCapabilityAdapter): void {
    this.adapterRegistry.register(adapter);
  }

  public resolve(input: {
    providerName?: string | null;
    modelName?: string | null;
    capability: ProviderNativeCapability;
    executionMode?: ProviderNativeExecutionMode;
  }): ProviderNativeCapabilityDecision {
    const providerName = normalize(input.providerName);
    const providerFamily = this.resolveProviderFamily(providerName);
    const entry = this.resolveEntry(providerFamily, input.capability, input.executionMode);
    return {
      ...entry,
      providerName: providerName || 'unknown',
      modelName: normalize(input.modelName) || null,
    };
  }

  public plan(input: {
    providerName?: string | null;
    modelName?: string | null;
    capabilities: ProviderNativeCapability[];
    reason: string;
    executionMode?: ProviderNativeExecutionMode;
  }): ProviderNativeToolRequest[] {
    return input.capabilities
      .map((capability) => this.resolve({
        providerName: input.providerName,
        modelName: input.modelName,
        capability,
        executionMode: input.executionMode,
      }))
      .filter((decision) => decision.status === 'native_enabled' && decision.providerToolName)
      .map((decision) => ({
        name: decision.providerToolName!,
        reason: input.reason || decision.notes[0] || `Provider-native ${decision.capability}.`,
        requiredEvidence: decision.requiredEvidence === 'grounding_metadata'
          ? 'grounding_metadata'
          : decision.requiredEvidence === 'citations'
            ? 'citations'
            : 'none',
      }));
  }

  public assessFallback(input: {
    providerName?: string | null;
    modelName?: string | null;
    metadata?: Record<string, unknown> | null;
    content?: string | null;
  }): ProviderNativeFallbackAssessment[] {
    const nativeTools = record(input.metadata?.providerNativeTools);
    const requested = collectRequestedNativeToolNames(nativeTools);
    const activated = collectStringList(nativeTools.activated);
    const assessments: ProviderNativeFallbackAssessment[] = [];

    if (requested.has('google_search') || activated.has('google_search') || record(nativeTools.googleSearch).used === true) {
      assessments.push(this.assessSearch({
        providerName: input.providerName,
        modelName: input.modelName,
        providerToolName: 'google_search',
        metadata: input.metadata,
        content: input.content,
      }));
    }

    if (requested.has('provider_web_search') || activated.has('provider_web_search')) {
      assessments.push(this.assessSearch({
        providerName: input.providerName,
        modelName: input.modelName,
        providerToolName: 'provider_web_search',
        metadata: input.metadata,
        content: input.content,
      }));
    }

    return assessments;
  }

  public summarizeMetadata(input: {
    providerName?: string | null;
    modelName?: string | null;
    metadata?: Record<string, unknown> | null;
    content?: string | null;
  }): Record<string, unknown> {
    const assessments = this.assessFallback(input);
    const nativeTokenStreaming = record(input.metadata).providerNativeTokenStreaming === true
      ? this.resolve({
        providerName: input.providerName,
        modelName: input.modelName,
        capability: 'native_token_streaming',
      })
      : null;
    return {
      version: PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
      assessments,
      ...(nativeTokenStreaming ? { nativeTokenStreaming } : {}),
      fallbackRecommended: assessments.some((assessment) => assessment.fallbackRecommended),
    };
  }

  private assessSearch(input: {
    providerName?: string | null;
    modelName?: string | null;
    providerToolName: 'google_search' | 'provider_web_search';
    metadata?: Record<string, unknown> | null;
    content?: string | null;
  }): ProviderNativeFallbackAssessment {
    const decision = this.resolve({
      providerName: input.providerName,
      modelName: input.modelName,
      capability: 'native_search',
    });
    const citationCount = countProviderCitations(input.metadata);
    const content = String(input.content || '');
    const contentHasSourceUrl = content.includes('http://') || content.includes('https://');
    const evidenceSatisfied = citationCount > 0 || contentHasSourceUrl;
    return {
      capability: 'native_search',
      providerToolName: input.providerToolName,
      fallbackToolName: decision.fallbackToolName,
      fallbackRecommended: decision.status === 'native_enabled'
        && Boolean(decision.fallbackToolName)
        && !evidenceSatisfied,
      reason: evidenceSatisfied ? 'Provider-native search returned verifiable citation evidence.'
        : 'Provider-native search did not return verifiable citations or source URLs.',
      evidenceSatisfied,
      citationCount,
      policy: decision.policy,
    };
  }

  private resolveEntry(
    providerFamily: string,
    capability: ProviderNativeCapability,
    executionMode?: ProviderNativeExecutionMode,
  ): ProviderNativeCapabilityEntry {
    const entry = this.adapterRegistry.resolveEntry(providerFamily, capability, executionMode);
    if (entry) {
      return entry;
    }
    return {
      version: PROVIDER_NATIVE_CAPABILITY_MATRIX_VERSION,
      providerFamily,
      capability,
      status: 'unsupported',
      providerToolName: null,
      fallbackToolName: null,
      requiredEvidence: 'none',
      policy: {
        risk: 'unsupported',
        approvalRequired: false,
        receiptRequired: false,
        allowWithoutApproval: false,
        outputTrust: 'untrusted_provider_output',
      },
      notes: ['No provider-native adapter is registered for this capability yet.'],
    };
  }

  private resolveProviderFamily(providerName: string): string {
    const normalized = normalize(providerName);
    if (!normalized) return 'unknown';
    const family = this.adapterRegistry.resolveFamily(normalized);
    if (family !== normalized) {
      return family;
    }
    const catalogEntry = providerCatalogRegistry.get(normalized);
    if (catalogEntry) {
      return this.adapterRegistry.resolveFamily(catalogEntry.id);
    }
    return normalized;
  }
}

function countProviderCitations(metadata: Record<string, unknown> | null | undefined): number {
  const nativeTools = record(metadata?.providerNativeTools);
  const googleSearch = record(nativeTools.googleSearch);
  const citationCount = Number(googleSearch.citationCount || 0);
  if (Number.isFinite(citationCount) && citationCount > 0) {
    return citationCount;
  }
  const citations = Array.isArray(googleSearch.citations) ? googleSearch.citations : [];
  if (citations.length > 0) {
    return citations.length;
  }
  const genericCitations = Array.isArray(nativeTools.citations) ? nativeTools.citations : [];
  return genericCitations.length;
}

function collectRequestedNativeToolNames(value: Record<string, unknown>): Set<string> {
  const requested = value.requested;
  if (!Array.isArray(requested)) {
    return new Set();
  }
  return new Set(requested
    .map((item) => typeof item === 'string' ? item : record(item).name)
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0));
}

function collectStringList(value: unknown): Set<string> {
  if (!Array.isArray(value)) {
    return new Set();
  }
  return new Set(value.map((item) => String(item || '').trim()).filter(Boolean));
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function normalize(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}
