/**
 * Late-bound canonical route resolution (Phase 2 of the runtime unification
 * plan). Resolves provider, model, wire protocol, endpoint and credential
 * reference together at the execution boundary, so no module can freeze a
 * provider choice at import time. Raw secrets never enter a route:
 * `credentialRef` only names the credential store entry.
 */

import { config } from '../../config/index.js';
import { ProviderFactory, type ProviderFactoryRuntimeTarget } from '../../providers/ProviderFactory.js';
import { resolveProviderDefaultModel } from '../providers/catalog/UniversalProviderCatalog.js';
import {
  DynamicModelCatalogService,
  type ModelDefinition,
} from '../providers/catalog/DynamicModelCatalogService.js';
import {
  providerCatalogRegistry,
  type RegisteredProvider,
} from '../providers/catalog/ProviderCatalogRegistry.js';
import { resolveUserProviderSelection } from '../UserSelectionResolver.js';
import { redactSensitiveText } from '../../security/SensitiveDataGuard.js';
import type { ToolCallingTrack } from './ModelToolCallingCapabilityTracker.js';
import { ToolCallingCapabilityPolicy, type ObservedToolCallingEvidence } from './ToolCallingCapabilityPolicy.js';
import { getProviderPlugin, type ProviderPluginMetadata } from '../../providers/plugin/ProviderPluginSeam.js';
import { CapabilityProbeEvidenceStore } from './CapabilityProbeEvidenceStore.js';
import {
  newRouteReceiptId,
  parseResolvedModelRoute,
  RESOLVED_MODEL_ROUTE_CONTRACT_VERSION,
  RUNTIME_FAILURE_TAXONOMY_CONTRACT_VERSION,
  RuntimeModelFailureError,
  toProviderProtocol,
  type CapabilityEvidence,
  type ModelCapabilities,
  type ProviderProtocol,
  type ResolvedModelRoute,
  type RuntimeFailureClass,
  type RuntimeRouteInput,
  type StreamingMode,
  type StructuredOutputMode,
  type ToolCallingMode,
} from '../../contracts/runtime/model/index.js';

/** Capabilities plus the evidence records backing each value. */
export type RuntimeCapabilitiesResolution = {
  capabilities: ModelCapabilities;
  evidence: CapabilityEvidence[];
  toolCalling: ToolCallingMode;
  streaming: StreamingMode;
  structuredOutput: StructuredOutputMode;
};

export type RuntimeRouteResolverDeps = {
  /** Composition-level provider hint; consulted before the live user selection. */
  preferredProviderName?: () => string;
  normalizeProviderName?: (name: string) => string;
  resolveRuntimeTarget?: (providerId: string) => ProviderFactoryRuntimeTarget;
  resolveDefaultModel?: (providerId: string) => string;
  resolveSelection?: () => { providerId: string | null; modelId: string | null };
  lookupModelDefinition?: (providerId: string, modelId: string) => ModelDefinition | null;
  lookupRegisteredProvider?: (providerId: string) => RegisteredProvider | null;
  observedToolCalling?: (providerId: string, modelId: string) => ToolCallingTrack;
  observedToolCallingEvidence?: (providerId: string, modelId: string) => ObservedToolCallingEvidence | null;
  capabilityPolicy?: ToolCallingCapabilityPolicy;
  /** Provider plugin seam (Phase 10): metadata governs route for plugin ids. */
  pluginMetadataLookup?: (providerId: string) => ProviderPluginMetadata | null;
  /** Live-probe evidence (source 'probe') overriding adapter/catalog guesses. */
  probeEvidence?: (providerId: string, modelId: string, protocol: string) => CapabilityEvidence[];
  now?: () => Date;
};

const ANTHROPIC_CACHING_PROTOCOLS: ProviderProtocol[] = ['anthropic', 'anthropic_compatible', 'claude_native'];

/** Matches the tracker default; only used to synthesize evidence from injected bare-track fakes. */
const OBSERVED_TRACK_TTL_MS = 10 * 60 * 1000;

export class RuntimeRouteResolver {
  private readonly evidenceByRoute = new WeakMap<ResolvedModelRoute, CapabilityEvidence[]>();

  constructor(private readonly deps: RuntimeRouteResolverDeps = {}) {}

  /** Resolve the canonical route for a call. Always re-reads live config sources. */
  public resolve(input: RuntimeRouteInput = {}): ResolvedModelRoute {
    const providerId = this.resolveProviderId(input);
    const target = this.resolveTarget(providerId);
    if (!target.runtimeSupported) {
      throw this.routeFailure(
        'invalid_request',
        providerId,
        '',
        `Provider "${providerId}" cannot serve chat requests. Choose a runtime-supported provider.`,
      );
    }
    const modelId = this.resolveModelId(input, providerId, target);
    const protocol = this.resolveProtocol(providerId, target);
    const baseUrl = this.normalizeBaseUrl(providerId, target.baseUrl, protocol);
    const credentialRef = this.resolveCredentialRef(providerId);
    const described = this.describeCapabilities(providerId, modelId, protocol);

    const route: ResolvedModelRoute = {
      providerId,
      modelId,
      protocol,
      baseUrl,
      credentialRef,
      toolCalling: described.toolCalling,
      streaming: described.streaming,
      structuredOutput: described.structuredOutput,
      capabilities: described.capabilities,
      ...(described.capabilities.maxInputTokens !== undefined
        ? { contextWindow: described.capabilities.maxInputTokens }
        : {}),
      routeReceiptId: newRouteReceiptId(),
      contractVersion: RESOLVED_MODEL_ROUTE_CONTRACT_VERSION,
    };
    // Boundary self-validation: a route that cannot be persisted must never leak out.
    const validated = parseResolvedModelRoute(route);
    this.evidenceByRoute.set(validated, described.evidence);
    return validated;
  }

  public capabilityEvidence(route: ResolvedModelRoute): CapabilityEvidence[] {
    return this.evidenceByRoute.get(route) ?? [];
  }

  /** Wire protocol for an already-normalized provider id; 'custom' when unknown. */
  public protocolFor(providerId: string): ProviderProtocol {
    return toProviderProtocol(this.registeredProvider(providerId)?.protocol) ?? 'custom';
  }

  private resolveProviderId(input: RuntimeRouteInput): string {
    const hint = String(input.providerName || this.deps.preferredProviderName?.() || '').trim();
    if (hint) {
      return this.normalizeProviderName(hint);
    }
    const selection = this.selection();
    const fromSelection = String(selection.providerId || '').trim();
    if (!fromSelection) {
      throw this.routeFailure(
        'invalid_request',
        '(none)',
        '',
        'No provider selected. Choose a provider with setup or `zavorth providers switch`.',
      );
    }
    return this.normalizeProviderName(fromSelection);
  }

  private selection(): { providerId: string | null; modelId: string | null } {
    if (this.deps.resolveSelection) {
      return this.deps.resolveSelection();
    }
    const selection = resolveUserProviderSelection({
      configProviderId: config.llmProvider || null,
    });
    return { providerId: selection.providerId, modelId: selection.modelId };
  }

  private normalizeProviderName(name: string): string {
    try {
      return (this.deps.normalizeProviderName ?? ((value) => ProviderFactory.normalizeProviderName(value)))(name);
    } catch (error) {
      const reason = redactSensitiveText(error instanceof Error ? error.message : String(error));
      throw this.routeFailure(
        'not_found',
        name,
        '',
        `${reason} Register the provider or choose a configured one.`,
      );
    }
  }

  private resolveTarget(providerId: string): ProviderFactoryRuntimeTarget {
    try {
      return (this.deps.resolveRuntimeTarget ?? ((value) => ProviderFactory.resolveRuntimeTarget(value)))(providerId);
    } catch (error) {
      const reason = redactSensitiveText(error instanceof Error ? error.message : String(error));
      throw this.routeFailure(
        'not_found',
        providerId,
        '',
        `${reason} This provider cannot be described as a canonical route yet; bespoke transports land with the provider seams (Phase 10).`,
      );
    }
  }

  private resolveModelId(
    input: RuntimeRouteInput,
    providerId: string,
    target: ProviderFactoryRuntimeTarget,
  ): string {
    const explicit = String(input.modelName || '').trim();
    if (explicit) {
      return explicit;
    }
    const selection = this.selection();
    if (selection.providerId === providerId && selection.modelId) {
      return selection.modelId;
    }
    const fromDefault = this.defaultModel(providerId);
    if (fromDefault) {
      return fromDefault;
    }
    const fromTarget = String(target.modelName || '').trim();
    if (fromTarget) {
      return fromTarget;
    }
    throw this.routeFailure(
      'invalid_request',
      providerId,
      '',
      `Provider "${providerId}" has no model configured. Select a model with setup or pass one explicitly.`,
    );
  }

  private defaultModel(providerId: string): string {
    try {
      return String((this.deps.resolveDefaultModel ?? resolveProviderDefaultModel)(providerId) || '').trim();
    } catch {
      return '';
    }
  }

  private resolveProtocol(providerId: string, target: ProviderFactoryRuntimeTarget): ProviderProtocol {
    const pluginMeta = this.pluginMetadata(providerId);
    if (pluginMeta) {
      // A plugin declares its own wire protocol (custom/bespoke clients included).
      return toProviderProtocol(pluginMeta.protocol) ?? 'custom';
    }
    const fromEntry = toProviderProtocol(this.registeredProvider(providerId)?.protocol);
    if (fromEntry) {
      return fromEntry;
    }
    return toProviderProtocol(target.adapterKind) ?? 'custom';
  }

  /** Plugin seam metadata (Phase 10) for a provider id, when registered. */
  private pluginMetadata(providerId: string): ProviderPluginMetadata | null {
    try {
      return (this.deps.pluginMetadataLookup ?? ((id) => getProviderPlugin(id)?.metadata ?? null))(providerId);
    } catch {
      return null;
    }
  }

  private registeredProvider(providerId: string): RegisteredProvider | null {
    try {
      return (this.deps.lookupRegisteredProvider ?? ((value) => providerCatalogRegistry.get(value)))(providerId);
    } catch {
      return null;
    }
  }

  private normalizeBaseUrl(
    providerId: string,
    rawBaseUrl: string | null | undefined,
    protocol: ProviderProtocol,
  ): string {
    const raw = String(rawBaseUrl || '').trim();
    let end = raw.length;
    while (end > 0 && raw[end - 1] === '/') {
      end--;
    }
    const baseUrl = raw.substring(0, end);
    if (protocol === 'bespoke') {
      // URL-less bespoke transports are valid canonical routes; the plugin's
      // own client owns how it reaches the model.
      return baseUrl;
    }
    const lowerUrl = baseUrl.toLowerCase();
    if (!lowerUrl.startsWith('http://') && !lowerUrl.startsWith('https://')) {
      throw this.routeFailure(
        'invalid_request',
        providerId,
        '',
        `Provider "${providerId}" has no HTTP endpoint to describe a canonical route.`,
      );
    }
    return baseUrl;
  }

  private resolveCredentialRef(providerId: string): string {
    const pluginMeta = this.pluginMetadata(providerId);
    if (pluginMeta) {
      const envKey = String(pluginMeta.credentialEnv || '').trim();
      return envKey ? `env:${envKey}` : '';
    }
    const registered = this.registeredProvider(providerId);
    if (!registered) {
      return '';
    }
    if (registered.category === 'local') {
      return '';
    }
    const envKey = String(
      registered.apiKeyEnv
      || this.dynamicCredentialEnvKey(providerId)
      || registered.envKey
      || '',
    ).trim();
    return envKey ? `env:${envKey}` : '';
  }

  private dynamicCredentialEnvKey(providerId: string): string {
    try {
      return DynamicModelCatalogService.getProvider(providerId)?.env?.[0] || '';
    } catch {
      return '';
    }
  }

  private describeCapabilities(
    providerId: string,
    modelId: string,
    protocol: ProviderProtocol,
  ): RuntimeCapabilitiesResolution {
    const observedAt = (this.deps.now ?? (() => new Date()))().toISOString();
    const pluginMeta = this.pluginMetadata(providerId);
    if (pluginMeta) {
      return this.withProbeEvidence(
        this.describePluginCapabilities(pluginMeta, observedAt),
        providerId,
        modelId,
        protocol,
      );
    }
    const model = this.lookupModelDefinition(providerId, modelId);
    const toolCalling = this.resolveCapabilityPolicy().assess({
      providerId,
      modelId,
      protocol,
      catalogModel: model,
    });

    // Streaming reach reflects what the universal adapter actually speaks:
    // native SSE/NDJSON for openai-compatible and ollama transports, the
    // shared decorator's terminal projection otherwise.
    const streaming: StreamingMode = protocol === 'openai_compatible' || protocol === 'local_openai_compatible' || protocol === 'ollama_native'
      ? 'native'
      : 'adapted';
    const structuredOutput: StructuredOutputMode = model?.structured_output === true ? 'native' : 'unsupported';

    const capabilities: ModelCapabilities = {
      chat: true,
      tools: toolCalling.tools,
      structuredOutput: structuredOutput === 'native',
      streaming: true,
      vision: model?.attachment === true,
      reasoning: model?.reasoning === true,
      promptCaching: ANTHROPIC_CACHING_PROTOCOLS.includes(protocol),
      ...(model?.limit?.context !== undefined ? { maxInputTokens: model.limit.context } : {}),
      ...(model?.limit?.output !== undefined ? { maxOutputTokens: model.limit.output } : {}),
    };

    const evidence: CapabilityEvidence[] = [
      { capability: 'chat', value: capabilities.chat, source: 'adapter', confidence: 0.9, observedAt },
      ...toolCalling.evidence,
      {
        capability: 'structuredOutput',
        value: capabilities.structuredOutput,
        source: model ? 'catalog' : 'adapter',
        confidence: model ? 0.8 : 0.3,
        observedAt,
      },
      { capability: 'streamingMode', value: streaming, source: 'adapter', confidence: 0.8, observedAt },
      { capability: 'promptCaching', value: capabilities.promptCaching, source: 'adapter', confidence: 0.6, observedAt },
    ];
    if (model?.limit?.context !== undefined) {
      evidence.push({ capability: 'maxInputTokens', value: model.limit.context, source: 'catalog', confidence: 0.9, observedAt });
    }
    if (model?.limit?.output !== undefined) {
      evidence.push({ capability: 'maxOutputTokens', value: model.limit.output, source: 'catalog', confidence: 0.9, observedAt });
    }

    return this.withProbeEvidence(
      { capabilities, evidence, toolCalling: toolCalling.mode, streaming, structuredOutput },
      providerId,
      modelId,
      protocol,
    );
  }

  /**
   * Fresh live-probe evidence replaces adapter/catalog records for the same
   * capability: a passing canary against the real upstream outranks guesses.
   */
  private withProbeEvidence(
    resolution: RuntimeCapabilitiesResolution,
    providerId: string,
    modelId: string,
    protocol: string,
  ): RuntimeCapabilitiesResolution {
    const probes = (this.deps.probeEvidence
      ?? ((p, m, pr) => CapabilityProbeEvidenceStore.getInstance().evidenceFor(p, m, pr)))(
      providerId,
      modelId,
      protocol,
    );
    if (probes.length === 0) {
      return resolution;
    }
    const byCapability = new Map(resolution.evidence.map((entry) => [entry.capability, entry]));
    for (const probe of probes) {
      byCapability.set(probe.capability, probe);
    }
    return { ...resolution, evidence: Array.from(byCapability.values()) };
  }

  /**
   * Plugin-declared capabilities (Phase 10 seam): what a plugin claims it can
   * do is taken verbatim — including capability rejections ("sem tools",
   * "somente streaming", "rejeita capabilities"). Evidence source 'adapter'
   * records the plugin itself as the authority.
   */
  private describePluginCapabilities(
    pluginMeta: ProviderPluginMetadata,
    observedAt: string,
  ): RuntimeCapabilitiesResolution {
    const declared = pluginMeta.capabilities ?? {};
    const toolCalling: ToolCallingMode = pluginMeta.toolCalling ?? (declared.tools === true ? 'native' : 'unknown');
    const streaming: StreamingMode = pluginMeta.streamingMode
      ?? (declared.streaming === true ? 'native' : 'unsupported');
    const structuredOutput: StructuredOutputMode = declared.structuredOutput === true ? 'native' : 'unsupported';

    const capabilities: ModelCapabilities = {
      chat: declared.chat ?? true,
      tools: declared.tools ?? toolCalling !== 'unknown',
      structuredOutput: declared.structuredOutput ?? false,
      streaming: declared.streaming ?? streaming !== 'unsupported',
      vision: declared.vision ?? false,
      reasoning: declared.reasoning ?? false,
      promptCaching: declared.promptCaching ?? false,
    };

    const evidence: CapabilityEvidence[] = [
      { capability: 'chat', value: capabilities.chat, source: 'adapter', confidence: 0.85, observedAt },
      { capability: 'tools', value: capabilities.tools, source: 'adapter', confidence: 0.85, observedAt },
      { capability: 'toolCallingMode', value: toolCalling, source: 'adapter', confidence: 0.85, observedAt },
      { capability: 'streamingMode', value: streaming, source: 'adapter', confidence: 0.85, observedAt },
      { capability: 'structuredOutput', value: capabilities.structuredOutput, source: 'adapter', confidence: 0.85, observedAt },
    ];

    return { capabilities, evidence, toolCalling, streaming, structuredOutput };
  }

  /**
   * Single owner of the tool-calling evidence (Phase 3). When the resolver is
   * given a bare-track fake, it is adapted into evidence so behavior stays
   * injectable; otherwise the policy reads the tracker's real evidence.
   */
  private resolveCapabilityPolicy(): ToolCallingCapabilityPolicy {
    if (this.deps.capabilityPolicy) {
      return this.deps.capabilityPolicy;
    }
    if (this.deps.observedToolCallingEvidence) {
      return new ToolCallingCapabilityPolicy({
        observed: this.deps.observedToolCallingEvidence,
        ...(this.deps.now ? { now: this.deps.now } : {}),
      });
    }
    if (this.deps.observedToolCalling) {
      const observedTrack = this.deps.observedToolCalling;
      const clock = this.deps.now ?? (() => new Date());
      return new ToolCallingCapabilityPolicy({
        observed: (providerId, modelId) => {
          const track = observedTrack(providerId, modelId);
          if (track === 'unknown') {
            return null;
          }
          const nowMs = clock().getTime();
          return { track, observedAtMs: nowMs, expiresAtMs: nowMs + OBSERVED_TRACK_TTL_MS };
        },
        ...(this.deps.now ? { now: this.deps.now } : {}),
      });
    }
    return new ToolCallingCapabilityPolicy(this.deps.now ? { now: this.deps.now } : {});
  }

  private lookupModelDefinition(providerId: string, modelId: string): ModelDefinition | null {
    if (this.deps.lookupModelDefinition) {
      return this.deps.lookupModelDefinition(providerId, modelId);
    }
    try {
      return DynamicModelCatalogService.getModel(modelId, providerId);
    } catch {
      return null;
     }
   }
 
   private routeFailure(
    failureClass: RuntimeFailureClass,
    providerId: string,
    modelId: string,
    message: string,
  ): RuntimeModelFailureError {
    return new RuntimeModelFailureError({
      failureClass,
      message: redactSensitiveText(message),
      providerId,
      modelId,
      protocol: 'custom',
      contractVersion: RUNTIME_FAILURE_TAXONOMY_CONTRACT_VERSION,
    });
  }
}
