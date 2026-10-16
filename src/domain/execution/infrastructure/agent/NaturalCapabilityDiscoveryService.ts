import {
  CapabilityLoopGovernanceService,
} from './CapabilityLoopGovernanceService.js';
import { collapseWhitespace } from '../../../../i18n/caseInsensitiveReplace.js';
import type { ToolExposurePolicyHintProfile } from './ToolExposurePolicy.js';
import { inferUniversalAgentRequestedTools } from './UniversalAgentRequestHeuristics.js';
import { assessSwarmWorkload } from './SwarmWorkloadAssessmentService.js';
import type {
  UniversalAgentChannel,
  UniversalToolRiskLevel,
} from './UniversalAgentRuntimeTypes.js';
import { resolveToolGroupCatalogEntry, ToolGroupCatalog } from '../../../../shared/runtime/agent/tools/ToolGroupCatalog.js';
import { matchSemanticDescriptors } from '../../../../shared/runtime/agent/tools/SemanticIntentMatcher.js';
import { LocalEmbeddingService } from '../../../../domain/memory/infrastructure/embeddings/LocalEmbeddingService.js';
import {
  buildToolExecutionFailure,
  type ToolExecutionFailure,
} from '../../../../domain/ecosystem/tools/ToolExecutionFailure.js';
import type { ToolDeclarativeMetadata } from '../../../../domain/ecosystem/tools/ToolDeclarativeMetadata.js';
import { resolveToolDeclarativeMetadata } from '../../../../domain/ecosystem/tools/ToolDeclarativeMetadata.js';

export const NATURAL_CAPABILITY_DISCOVERY_CONTRACT_VERSION = '2026-05-03.capability-discovery' as const;

export const TIER_0_INTRINSIC_META_TOOLS: readonly string[] = [
  'system_introspect',
  'system_config',
  'ui_extension',
  'subagent_spawn',
  'selfmod',
  'selfmod_preview',
  'selfmod_apply',
  'self_modification',
] as const;

/**
 * Candidate id prefix of the always-on Tier-0 intrinsic meta-tool
 * recommendations. They are injected for every discovery call, so callers
 * validating "did anything actually match this request?" must look past them.
 */
const INTRINSIC_CANDIDATE_ID_PREFIX = 'intrinsic:';

export type NaturalCapabilityDiscoveryIntentCategory =
  | 'workspace-inspection'
  | 'workspace-mutation'
  | 'shell-execution'
  | 'web-research'
  | 'memory-recall'
  | 'selfmod-preview'
  | 'computer-use'
  | 'swarm-escalation'
  | 'multi-model-consensus'
  | 'channel-or-node'
  | 'policy-or-session'
  | 'design-studio'
  | 'sandbox-execution'
  | 'unknown'
  | (string & NonNullable<unknown>);

export type NaturalCapabilityDiscoveryRecommendation = {
  id: string;
  label: string;
  source: 'natural-language' | 'requested-tool' | 'tool-catalog' | 'strong-capability' | 'metadata';
  capabilityId?: string;
  toolIds: string[];
  groups: string[];
  score: number;
  confidence: number;
  risk: UniversalToolRiskLevel;
  requiresApproval: boolean;
  previewRequired: boolean;
  permission: 'none' | 'preview' | 'approval' | 'operator';
  reason: string;
  nextSafeAction: string;
};

export type NaturalCapabilityDiscoverySnapshot = {
  contractVersion: typeof NATURAL_CAPABILITY_DISCOVERY_CONTRACT_VERSION;
  source: 'NaturalCapabilityDiscoveryService';
  generatedAt: string;
  query: {
    text: string;
    surface: UniversalAgentChannel | 'unknown';
    requestedTools: string[];
  };
  intentCategory: NaturalCapabilityDiscoveryIntentCategory;
  confidence: number;
  recommendedToolNames: string[];
  groups: string[];
  recommendations: NaturalCapabilityDiscoveryRecommendation[];
  toolHintProfile: ToolExposurePolicyHintProfile;
  safety: {
    noExecutionPerformed: true;
    naturalLanguageDoesNotBypassPolicy: true;
    highestRisk: UniversalToolRiskLevel;
    requiresApproval: boolean;
    previewRequired: boolean;
    approvalRequiredToolIds: string[];
    previewRequiredToolIds: string[];
  };
  quarantine: {
    importedCapabilityTrustPresent: boolean;
    quarantinedCount: number;
    blockedToolIds: string[];
    warning: string | null;
  };
  receipts: Array<{
    id: string;
    kind: 'match' | 'policy' | 'quarantine' | 'fallback';
    detail: string;
  }>;
  surface: {
    cliCommand: string;
    zavorthControlPath: string;
  };
  nextSafeAction: string;
};

export type NaturalCapabilityDiscoveryInput = {
  text: string;
  surface?: UniversalAgentChannel | 'unknown' | null;
  requestedTools?: string[] | null;
  metadata?: Record<string, unknown> | null;
  generatedAt?: string | null;
};

type StrongCapabilityCatalogEntry = ReturnType<CapabilityLoopGovernanceService['listCatalog']>[number];

type Candidate = {
  id: string;
  label: string;
  source: NaturalCapabilityDiscoveryRecommendation['source'];
  capabilityId?: string;
  toolIds: string[];
  groups: string[];
  score: number;
  risk: UniversalToolRiskLevel;
  requiresApproval: boolean;
  previewRequired: boolean;
  permission: NaturalCapabilityDiscoveryRecommendation['permission'];
  reason: string;
};

/** Reserved; free-text phrase→category maps are not used. */


function normalizeText(value: unknown, fallback = ''): string {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function normalizeSearchText(value: unknown): string {
  return normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function normalizeList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return Array.from(new Set(value.map((entry) => normalizeText(entry)).filter(Boolean)));
}

function recordOrNull(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function riskScore(risk: UniversalToolRiskLevel): number {
  if (risk === 'danger') {
    return 3;
  }
  if (risk === 'attention') {
    return 2;
  }
  if (risk === 'unknown') {
    return 1;
  }
  return 0;
}

function maxRisk(values: UniversalToolRiskLevel[]): UniversalToolRiskLevel {
  const score = Math.max(0, ...values.map(riskScore));
  if (score >= 3) {
    return 'danger';
  }
  if (score === 2) {
    return 'attention';
  }
  if (score === 1) {
    return 'unknown';
  }
  return 'safe';
}

function humanize(value: string): string {
  return collapseWhitespace(value
    .replace(/[._:-]+/g, ' '))
    .trim()
    .replace(/^./, (letter) => letter.toUpperCase()) || 'Capability';
}

function inferRisk(toolId: string): UniversalToolRiskLevel {
  const entry = resolveToolGroupCatalogEntry(toolId);
  if (entry) {
    return entry.risk;
  }
  const normalized = toolId.toLowerCase();
  if (normalized.includes('write') || normalized.includes('shell') || normalized.includes('exec') || normalized.includes('deploy') || normalized.includes('invoke')) {
    return 'danger';
  }
  if (normalized.includes('network') || normalized.includes('search') || normalized.includes('send') || normalized.includes('pdf')) {
    return 'attention';
  }
  if (normalized.includes('read') || normalized.includes('list') || normalized.includes('history')) {
    return 'safe';
  }
  return 'unknown';
}

function permissionFromRisk(toolIds: string[], risk: UniversalToolRiskLevel): NaturalCapabilityDiscoveryRecommendation['permission'] {
  if (toolIds.some((toolId) => toolId === 'watchmode.control' || toolId === 'echo_hands' || toolId === 'node.invoke')) {
    return 'operator';
  }
  if (toolIds.some((toolId) => toolId.startsWith('selfmod.'))) {
    return 'preview';
  }
  if (risk === 'danger' || risk === 'attention' || risk === 'unknown') {
    return 'approval';
  }
  return 'none';
}

function confidenceFromScore(score: number): number {
  return Math.max(0.25, Math.min(0.98, score / 10));
}

export class NaturalCapabilityDiscoveryService {
  private readonly capabilityLoop: CapabilityLoopGovernanceService;
  private readonly toolGroupCatalog: ToolGroupCatalog;
  private readonly semanticEmbedder: ((text: string) => number[] | null) | null;
  private readonly semanticThreshold: number;
  private readonly maxSemanticMatches: number;
  private readonly now: () => Date;
  private readonly declarativeMetadataByToolId: ((toolId: string) => ToolDeclarativeMetadata | null) | null;
  private readonly registeredDeclarativeMetadata = new Map<string, ToolDeclarativeMetadata>();
  private readonly indexedMcpTools = new Map<
    string,
    {
      name: string;
      description: string;
      parameters?: unknown;
      risk?: UniversalToolRiskLevel;
      group?: string;
      metadata?: unknown;
    }
  >();

  constructor(runtime: {
    capabilityLoop?: CapabilityLoopGovernanceService | null;
    toolGroupCatalog?: ToolGroupCatalog | null;
    /**
     * Pluggable text embedder for intent matching. Defaults to the offline
     * hashed embedding backend (deterministic, no network). Pass null to
     * disable semantic matching entirely.
     */
    semanticEmbedder?: ((text: string) => number[] | null) | null;
    /** Minimum cosine similarity in [0,1] for a semantic capability match. */
    semanticThreshold?: number;
    /** Maximum semantic matches admitted per discovery call. */
    maxSemanticMatches?: number;
    /**
     * Optional registry hook resolving a tool id to its declarative metadata
     * (F3). When present, grouping and intent-category derivation read the
     * tool's declared category/tags instead of name heuristics.
     */
    declarativeMetadataByToolId?: (toolId: string) => ToolDeclarativeMetadata | null;
    now?: () => Date;
  } = {}) {
    this.capabilityLoop = runtime.capabilityLoop || new CapabilityLoopGovernanceService();
    this.toolGroupCatalog = runtime.toolGroupCatalog || new ToolGroupCatalog();
    this.declarativeMetadataByToolId = runtime.declarativeMetadataByToolId || null;
    const localEmbeddings = new LocalEmbeddingService();
    this.semanticEmbedder = runtime.semanticEmbedder === null
      ? null
      : runtime.semanticEmbedder || ((text: string) => localEmbeddings.embedSync(text));
    this.semanticThreshold = runtime.semanticThreshold ?? 0.04;
    this.maxSemanticMatches = runtime.maxSemanticMatches ?? 6;
    this.now = runtime.now || (() => new Date());
  }

  public indexMcpTools(
    tools: Array<{
      name: string;
      description: string;
      parameters?: unknown;
      risk?: UniversalToolRiskLevel;
      group?: string;
      /** Declarative metadata channel carried by the MCP adapter (F3). */
      metadata?: unknown;
    }>,
  ): number {
    for (const tool of tools) {
      this.indexedMcpTools.set(tool.name, tool);
    }
    return this.indexedMcpTools.size;
  }

  public listIndexedMcpTools(): Array<{
    name: string;
    description: string;
    parameters?: unknown;
    risk?: UniversalToolRiskLevel;
    group?: string;
    metadata?: unknown;
  }> {
    return Array.from(this.indexedMcpTools.values());
  }

  /**
   * Registers one tool's declarative metadata (F3). Bootstrap/registries wire
   * tool declarations here so discovery derives groups and intent categories
   * from declarations instead of name heuristics.
   */
  public registerToolDeclarativeMetadata(toolId: string, metadata: unknown): void {
    const declared = resolveToolDeclarativeMetadata(metadata);
    if (declared) {
      this.registeredDeclarativeMetadata.set(toolId, declared);
    } else {
      this.registeredDeclarativeMetadata.delete(toolId);
    }
  }

  /** Declarative metadata for a tool id, or null when undeclared. */
  public toolDeclarativeMetadata(toolId: string): ToolDeclarativeMetadata | null {
    const registered = this.registeredDeclarativeMetadata.get(toolId);
    if (registered) return registered;
    const mcp = this.indexedMcpTools.get(toolId);
    if (mcp) return resolveToolDeclarativeMetadata(mcp.metadata);
    return this.declarativeMetadataByToolId ? this.declarativeMetadataByToolId(toolId) : null;
  }

  public discover(input: NaturalCapabilityDiscoveryInput): NaturalCapabilityDiscoverySnapshot {
    const generatedAt = normalizeText(input.generatedAt, this.now().toISOString());
    const text = normalizeText(input.text);
    const requestedTools = normalizeList(input.requestedTools);
    const metadata = input.metadata || {};
    const naturalTools = inferUniversalAgentRequestedTools({
      text,
      capabilityIds: requestedTools,
      fallbackTool: null,
    });
    const candidates = this.buildCandidates(text, naturalTools, requestedTools);
    const recommendations = this.dedupeCandidates(candidates)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .slice(0, 12)
      .map((candidate): NaturalCapabilityDiscoveryRecommendation => ({
        ...candidate,
        confidence: confidenceFromScore(candidate.score),
        nextSafeAction: this.nextSafeActionFor(candidate),
      }));
    const recommendedToolNames = Array.from(
      new Set([
        ...TIER_0_INTRINSIC_META_TOOLS,
        ...recommendations.flatMap((entry) => entry.toolIds),
      ]),
    ).slice(0, 24);
    const groups = Array.from(new Set(recommendations.flatMap((entry) => entry.groups))).slice(0, 8);
    const highestRisk = maxRisk(recommendations.map((entry) => entry.risk));
    const confidence = recommendations.length === 0
      ? 0
      : Math.max(...recommendations.map((entry) => entry.confidence));
    const intentCategory = this.resolveIntentCategory(text, recommendations);
    const quarantine = this.resolveQuarantine(metadata);
    const toolHintProfile: ToolExposurePolicyHintProfile = {
      intentCategory,
      groups,
      recommendedToolNames,
      toolExposureGatedByCognitiveFirewall: false,
      isHardGate: false,
      reason: recommendations.length > 0
        ? `Capability discovery recommended ${recommendations.length} item(s) from tools/catalog (category: ${intentCategory}).`
        : 'No capability inferred from technical tools, requestedTools, or catalog.',
    };

    return {
      contractVersion: NATURAL_CAPABILITY_DISCOVERY_CONTRACT_VERSION,
      source: 'NaturalCapabilityDiscoveryService',
      generatedAt,
      query: {
        text,
        surface: input.surface || 'unknown',
        requestedTools,
      },
      intentCategory,
      confidence,
      recommendedToolNames,
      groups,
      recommendations,
      toolHintProfile,
      safety: {
        noExecutionPerformed: true,
        naturalLanguageDoesNotBypassPolicy: true,
        highestRisk,
        requiresApproval: recommendations.some((entry) => entry.requiresApproval),
        previewRequired: recommendations.some((entry) => entry.previewRequired),
        approvalRequiredToolIds: recommendedToolNames.filter((toolId) => {
          const risk = inferRisk(toolId);
          return risk === 'danger' || risk === 'attention' || risk === 'unknown';
        }),
        previewRequiredToolIds: recommendedToolNames.filter((toolId) => toolId.startsWith('selfmod.')),
      },
      quarantine,
      receipts: this.buildReceipts(recommendations, quarantine),
      surface: {
        cliCommand: `zavorth discover "${text || '<request>'}" --json`,
        zavorthControlPath: '/zavorthControl...sector=skills',
      },
      nextSafeAction: this.nextSafeAction(recommendations, quarantine),
    };
  }

  private buildCandidates(
    text: string,
    naturalTools: string[],
    requestedTools: string[],
  ): Candidate[] {
    const candidates: Candidate[] = [];

    // Always include Tier-0 Intrinsic Meta-Tools for language-agnostic LLM self-governance
    for (const metaTool of TIER_0_INTRINSIC_META_TOOLS) {
      candidates.push({
        id: `${INTRINSIC_CANDIDATE_ID_PREFIX}${metaTool}`,
        label: `Intrinsic Meta-Tool: ${metaTool}`,
        source: 'tool-catalog',
        toolIds: [metaTool],
        groups: ['governance', 'meta'],
        score: 10,
        risk: metaTool.startsWith('selfmod') || metaTool === 'self_modification' ? 'danger' : 'safe',
        requiresApproval: metaTool === 'selfmod_apply' || metaTool === 'self_modification',
        previewRequired: metaTool.startsWith('selfmod') || metaTool === 'self_modification',
        permission: metaTool === 'selfmod_apply' || metaTool === 'self_modification' ? 'approval' : 'none',
        reason: 'Tier-0 intrinsic meta-tool always available for autonomous semantic evaluation.',
      });
    }

    const normalized = normalizeSearchText(text);
    const workload = assessSwarmWorkload({
      text,
      requestedTools,
    });

    if (workload.shouldUseSwarm) {
      const scaleToolIds = workload.shouldUseScalePlane ? ['swarm.run', 'swarm.scale'] : ['swarm.run'];
      candidates.push({
        id: workload.shouldUseScalePlane ? 'intent:swarm-scale-workload' : 'intent:swarm-workload',
        label: workload.shouldUseScalePlane ? 'Swarm Scale Workload' : 'Swarm Workload',
        source: 'metadata',
        toolIds: scaleToolIds,
        groups: ['general'],
        score: Math.max(8, Math.min(12, workload.score)),
        risk: 'attention',
        requiresApproval: true,
        previewRequired: false,
        permission: 'approval',
        reason: `Workload assessment: ${workload.reasons.join('; ')}.`,
      });
    }

    for (const toolId of naturalTools) {
      candidates.push(this.candidateFromTool(toolId, requestedTools.includes(toolId) ? 'requested-tool' : 'tool-catalog', 6));
    }

    for (const entry of this.capabilityLoop.listCatalog()) {
      const matched = this.strongCapabilityMatches(entry, normalized, naturalTools);
      if (!matched) {
        continue;
      }
      const risk = maxRisk(entry.toolIds.map(inferRisk));
      candidates.push({
        id: `strong:${entry.capabilityId}`,
        label: entry.label,
        source: 'strong-capability',
        capabilityId: entry.capabilityId,
        toolIds: entry.toolIds,
        groups: [entry.policyMode],
        score: entry.alwaysReady ? 4 : 8,
        risk,
        requiresApproval: entry.permission === 'approval' || entry.permission === 'operator' || risk === 'danger',
        previewRequired: entry.permission === 'preview' || entry.toolIds.some((toolId) => toolId.startsWith('selfmod.')),
        permission: entry.permission,
        reason: entry.description,
      });
    }

    for (const entry of this.toolGroupCatalog.list()) {
      if (!naturalTools.includes(entry.id) && !requestedTools.includes(entry.id)) {
        continue;
      }
      candidates.push({
        id: `tool-group:${entry.id}`,
        label: humanize(entry.id),
        source: 'tool-catalog',
        capabilityId: entry.id,
        toolIds: [entry.id],
        groups: [entry.group],
        score: 7,
        risk: entry.risk,
        requiresApproval: entry.requiresApproval,
        previewRequired: entry.policyTags.includes('preview-required') || entry.policyTags.includes('preview-first'),
        permission: permissionFromRisk([entry.id], entry.risk),
        reason: entry.description,
      });
    }

    for (const [toolName, mcp] of this.indexedMcpTools.entries()) {
      if (naturalTools.includes(toolName) || requestedTools.includes(toolName)) {
        candidates.push({
          id: `mcp:${toolName}`,
          label: humanize(toolName),
          source: 'tool-catalog',
          capabilityId: toolName,
          toolIds: [toolName],
          groups: [mcp.group || 'mcp'],
          score: 8,
          risk: mcp.risk || 'safe',
          requiresApproval: mcp.risk === 'danger',
          previewRequired: false,
          permission: permissionFromRisk([toolName], mcp.risk || 'safe'),
          reason: mcp.description,
        });
      }
    }

    for (const match of this.semanticMatches(text)) {
      candidates.push(match);
    }

    return candidates;
  }

  /**
   * Semantic intent pass: matches request text against capability and tool
   * descriptors by embedding cosine similarity. No keywords and no per-tool
   * rules — new catalog entries and tools are covered automatically through
   * their label and description.
   */
  private semanticMatches(text: string): Candidate[] {
    if (!this.semanticEmbedder) return [];
    type Descriptor = {
      id: string;
      label: string;
      description: string;
      toolIds: string[];
      groups: string[];
      kind: 'strong-capability' | 'tool-catalog';
      capabilityId?: string;
      risk?: UniversalToolRiskLevel;
      requiresApproval?: boolean;
      previewRequired?: boolean;
      permission?: 'none' | 'preview' | 'approval' | 'operator';
    };
    const descriptors: Descriptor[] = [];
    for (const entry of this.capabilityLoop.listCatalog()) {
      descriptors.push({
        id: entry.capabilityId,
        label: entry.label,
        description: entry.description,
        toolIds: [...entry.toolIds],
        groups: [entry.policyMode],
        kind: 'strong-capability',
        capabilityId: entry.capabilityId,
        permission: entry.permission,
      });
    }
    for (const entry of this.toolGroupCatalog.list()) {
      descriptors.push({
        id: `tool-group:${entry.id}`,
        label: humanize(entry.id),
        description: entry.description,
        toolIds: [entry.id],
        groups: [entry.group],
        kind: 'tool-catalog',
        capabilityId: entry.id,
        risk: entry.risk,
        requiresApproval: entry.requiresApproval,
        previewRequired: entry.policyTags.includes('preview-required') || entry.policyTags.includes('preview-first'),
      });
    }
    for (const mcp of this.indexedMcpTools.values()) {
      descriptors.push({
        id: `mcp:${mcp.name}`,
        label: humanize(mcp.name),
        description: mcp.description,
        toolIds: [mcp.name],
        groups: [mcp.group || 'mcp'],
        kind: 'tool-catalog',
        capabilityId: mcp.name,
        risk: mcp.risk || 'safe',
        requiresApproval: mcp.risk === 'danger',
        previewRequired: false,
      });
    }
    const matches: Candidate[] = [];
    for (const match of matchSemanticDescriptors(text, descriptors, this.semanticEmbedder, {
      threshold: this.semanticThreshold,
      maxMatches: this.maxSemanticMatches,
    })) {
      const descriptor = descriptors.find((entry) => entry.id === match.descriptor.id);
      if (!descriptor) continue;
      const risk = descriptor.risk || maxRisk(descriptor.toolIds.map(inferRisk));
      const requiresApproval = descriptor.requiresApproval ?? risk === 'danger';
      matches.push({
        id: `semantic:${descriptor.id}`,
        label: descriptor.label,
        source: descriptor.kind,
        capabilityId: descriptor.capabilityId,
        toolIds: [...descriptor.toolIds],
        groups: [...descriptor.groups],
        score: Math.min(10, 4 + 6 * match.score),
        risk,
        requiresApproval,
        previewRequired: descriptor.previewRequired ?? false,
        permission: descriptor.permission || permissionFromRisk(descriptor.toolIds, risk),
        reason: `Semantic intent match (${match.score.toFixed(2)}): ${descriptor.description}`,
      });
    }
    return matches;
  }

  private candidateFromTool(
    toolId: string,
    source: NaturalCapabilityDiscoveryRecommendation['source'],
    score: number,
  ): Candidate {
    const catalogEntry = resolveToolGroupCatalogEntry(toolId);
    const risk = catalogEntry?.risk || inferRisk(toolId);
    return {
      id: `tool:${toolId}`,
      label: humanize(toolId),
      source,
      capabilityId: toolId,
      toolIds: [toolId],
      groups: catalogEntry ? [catalogEntry.group] : [this.groupFromTool(toolId)],
      score,
      risk,
      requiresApproval: Boolean(catalogEntry?.requiresApproval) || risk === 'danger',
      previewRequired: this.previewRequiredFor(toolId, catalogEntry),
      permission: permissionFromRisk([toolId], risk),
      reason: catalogEntry?.description || `${toolId} inferred from requestedTools or technical signals.`,
    };
  }

  /**
   * Preview-first policy for a tool: its DECLARED tags when it carries
   * declarative metadata (F3), falling back to the legacy prefix heuristic
   * for tools not migrated yet.
   */
  private previewRequiredFor(toolId: string, catalogEntry: { policyTags: string[] } | null | undefined): boolean {
    const declared = this.toolDeclarativeMetadata(toolId);
    if (declared) {
      return declared.tags.some((tag) => tag === 'selfmod' || tag === 'preview-first')
        || Boolean(catalogEntry?.policyTags.includes('preview-first'));
    }
    return toolId.startsWith('selfmod.') || Boolean(catalogEntry?.policyTags.includes('preview-first'));
  }

  private dedupeCandidates(candidates: Candidate[]): Candidate[] {
    const byId = new Map<string, Candidate>();
    for (const candidate of candidates) {
      const key = candidate.capabilityId || candidate.toolIds.join('|') || candidate.id;
      const existing = byId.get(key);
      if (!existing || candidate.score > existing.score) {
        byId.set(key, candidate);
      }
    }
    return Array.from(byId.values());
  }

  private strongCapabilityMatches(
    entry: StrongCapabilityCatalogEntry,
    _normalizedText: string,
    naturalTools: string[],
  ): boolean {
    return entry.toolIds.some((toolId) => naturalTools.includes(toolId));
  }

  /**
   * Functional group of a tool: its DECLARED category when it carries
   * declarative metadata (F3), falling back to the legacy substring
   * heuristic for tools not migrated yet.
   */
  private groupFromTool(toolId: string): string {
    const declared = this.toolDeclarativeMetadata(toolId);
    if (declared) {
      return declared.category;
    }
    return this.heuristicGroupFromToolName(toolId);
  }

  /** Legacy name-substring heuristic — only for tools without declarations. */
  private heuristicGroupFromToolName(toolId: string): string {
    const normalized = toolId.toLowerCase();
    if (normalized.includes('memory')) {
      return 'memory';
    }
    if (normalized.includes('network') || normalized.includes('web')) {
      return 'network';
    }
    if (normalized.includes('write') || normalized.includes('read') || normalized.includes('workspace')) {
      return 'workspace';
    }
    if (normalized.includes('selfmod')) {
      return 'selfmod';
    }
    if (normalized.includes('design') || normalized.includes('canvas')) {
      return 'design';
    }
    if (normalized.includes('sandbox')) {
      return 'sandbox';
    }
    return 'general';
  }

  /**
   * Intent categories in priority order, each defined by a DECLARED tag
   * vocabulary (F3). The old substring heuristic remains as fallback for
   * tools that have not declared metadata yet.
   */
  private static readonly DECLARED_TAG_INTENT_TIERS: ReadonlyArray<
    readonly [readonly string[], NaturalCapabilityDiscoveryIntentCategory]
  > = [
    [['selfmod'], 'selfmod-preview'],
    [['swarm', 'delegate', 'subagent'], 'swarm-escalation'],
    [['consensus'], 'multi-model-consensus'],
    [['design', 'canvas'], 'design-studio'],
    [['sandbox'], 'sandbox-execution'],
    [['shell', 'exec', 'terminal'], 'shell-execution'],
    [['write', 'create', 'edit', 'patch'], 'workspace-mutation'],
    [['web', 'search', 'research', 'network'], 'web-research'],
    [['memory', 'session', 'recall'], 'memory-recall'],
    [['watch', 'desktop', 'computer'], 'computer-use'],
    [['read', 'list', 'file'], 'workspace-inspection'],
    [['node', 'channel'], 'channel-or-node'],
  ];

  private resolveIntentCategory(
    _text: string,
    recommendations: NaturalCapabilityDiscoveryRecommendation[],
  ): NaturalCapabilityDiscoveryIntentCategory {
    const toolIds = recommendations.flatMap((entry) => entry.toolIds).map((id) => id.toLowerCase());
    const isUndeclared = (id: string): boolean => this.toolDeclarativeMetadata(id) === null;

    // Declared tools are resolved EXCLUSIVELY by their declared tags;
    // undeclared tools keep the legacy name-substring heuristic.
    for (const [tags, category] of NaturalCapabilityDiscoveryService.DECLARED_TAG_INTENT_TIERS) {
      const declaredMatch = toolIds.some((id) => {
        const declared = this.toolDeclarativeMetadata(id);
        return declared !== null && declared.tags.some((tag) => tags.includes(tag));
      });
      if (declaredMatch) return category;

      switch (category) {
        case 'selfmod-preview':
          if (toolIds.some((id) => isUndeclared(id) && id.includes('selfmod'))) return category;
          break;
        case 'swarm-escalation':
          if (toolIds.some((id) => isUndeclared(id) && id.includes('swarm'))) return category;
          break;
        case 'multi-model-consensus':
          if (toolIds.some((id) => isUndeclared(id) && id.includes('consensus'))) return category;
          break;
        case 'design-studio':
          if (toolIds.some((id) => isUndeclared(id) && (id.includes('design') || id.includes('canvas')))) return category;
          break;
        case 'sandbox-execution':
          if (toolIds.some((id) => isUndeclared(id) && id.includes('sandbox'))) return category;
          break;
        case 'shell-execution':
          if (
            toolIds.some(
              (id) => isUndeclared(id) && (id.includes('shell') || id.includes('exec') || id === 'remote_shell'),
            )
          ) {
            return category;
          }
          break;
        case 'workspace-mutation':
          if (toolIds.some((id) => isUndeclared(id) && (id.includes('write') || id.includes('edit') || id.includes('patch')))) {
            return category;
          }
          break;
        case 'web-research':
          if (
            toolIds.some(
              (id) => isUndeclared(id) && (id.includes('web') || id.includes('network') || id.includes('search')),
            )
          ) {
            return category;
          }
          break;
        case 'memory-recall':
          if (toolIds.some((id) => isUndeclared(id) && (id.includes('memory') || id.includes('session')))) return category;
          break;
        case 'computer-use':
          if (
            toolIds.some(
              (id) => isUndeclared(id) && (id.includes('watch') || id.includes('desktop') || id.includes('computer')),
            )
          ) {
            return category;
          }
          break;
        case 'workspace-inspection':
          if (toolIds.some((id) => isUndeclared(id) && (id.includes('read') || id.includes('list')))) return category;
          break;
        case 'channel-or-node':
          if (toolIds.some((id) => isUndeclared(id) && (id.includes('node') || id.includes('channel')))) return category;
          break;
        default:
          break;
      }
    }
    return 'unknown';
  }

  private resolveQuarantine(metadata: Record<string, unknown>): NaturalCapabilityDiscoverySnapshot['quarantine'] {
    const importedTrust = recordOrNull(metadata.importedCapabilityTrust);
    const total = recordOrNull(importedTrust?.total);
    const blockedToolIds = normalizeList(importedTrust?.blockedTools);
    const quarantinedCount = Number(total?.quarantined || 0);
    return {
      importedCapabilityTrustPresent: Boolean(importedTrust),
      quarantinedCount: Number.isFinite(quarantinedCount) && quarantinedCount > 0 ? quarantinedCount : 0,
      blockedToolIds,
      warning: quarantinedCount > 0 || blockedToolIds.length > 0
        ? 'Quarantined Skills/MCP entries still block tool exposure.'
        : null,
    };
  }

  private buildReceipts(
    recommendations: NaturalCapabilityDiscoveryRecommendation[],
    quarantine: NaturalCapabilityDiscoverySnapshot['quarantine'],
  ): NaturalCapabilityDiscoverySnapshot['receipts'] {
    const receipts: NaturalCapabilityDiscoverySnapshot['receipts'] = recommendations.slice(0, 8).map((entry) => ({
      id: `capability-discovery:${entry.id}`,
      kind: 'match' as const,
      detail: `${entry.label}: ${entry.reason}`,
    }));
    receipts.push({
      id: 'capability-discovery:policy',
      kind: 'policy',
      detail: 'Discovery did not execute tools; it only fed ToolExposurePolicy.',
    });
    if (quarantine.warning) {
      receipts.push({
        id: 'capability-discovery:quarantine',
        kind: 'quarantine',
        detail: quarantine.warning,
      });
    }
    if (recommendations.length === 0) {
      receipts.push({
        id: 'capability-discovery:fallback',
        kind: 'fallback',
        detail: 'No strong capability was inferred; keep a direct response or ask for clarification.',
      });
    }
    return receipts;
  }

  private nextSafeActionFor(candidate: Candidate): string {
    if (candidate.previewRequired) {
      return 'Generate preview before any apply.';
    }
    if (candidate.permission === 'operator') {
      return 'Request operator permission and scope before controlling the environment.';
    }
    if (candidate.requiresApproval) {
      return 'Request approval before running sensitive tools.';
    }
    return 'Can expose as governed read access.';
  }

  private nextSafeAction(
    recommendations: NaturalCapabilityDiscoveryRecommendation[],
    quarantine: NaturalCapabilityDiscoverySnapshot['quarantine'],
  ): string {
    if (quarantine.warning) {
      return 'Review skill/MCP quarantine before exposing imported tools.';
    }
    if (recommendations.some((entry) => entry.previewRequired)) {
      return 'Start with preview and keep apply behind approval.';
    }
    if (recommendations.some((entry) => entry.requiresApproval)) {
      return 'Expose tools in confirm/restricted mode and request approval when necessary.';
    }
    if (recommendations.length === 0) {
      return 'Respond directly or ask for clarification when the target is ambiguous.';
    }
    return 'Expose governed read tools and register receipts in the run.';
  }
}

export interface ActivateCapabilitiesToolDescriptor {
  readonly name: 'activate_capabilities';
  readonly description: string;
  readonly category: 'agent-runtime';
  readonly dangerLevel: 'safe';
  readonly requiresPermission: false;
  readonly parameters: {
    readonly type: 'object';
    readonly properties: {
      readonly query: {
        readonly type: 'string';
        readonly description: 'Natural language intent or capability name to discover and pull mid-turn into active agent context.';
      };
      readonly family: {
        readonly type: 'string';
        readonly description:
          'Optional capability family or intent category (e.g. web-research, memory-recall, shell-execution). Alternative to query for machine-style activation.';
      };
      readonly tools: {
        readonly type: 'array';
        readonly items: { readonly type: 'string' };
        readonly description: 'Optional list of specific tool names to activate immediately.';
      };
      readonly limit: {
        readonly type: 'number';
        readonly description:
          'Optional maximum number of governed tools to materialize for the next native round (1-4, default 4).';
      };
    };
    readonly required: readonly ['query'];
  };
  readonly execute: (args: { query?: string; family?: string; tools?: string[]; limit?: number }) => Promise<{
    activatedTools: string[];
    recommendations: NaturalCapabilityDiscoveryRecommendation[];
    intentCategory: NaturalCapabilityDiscoveryIntentCategory;
    summary: string;
  }>;
}

/** Raw argument bag accepted by the activate_capabilities meta-tool at runtime surfaces. */
export type ActivateCapabilitiesToolArgs = {
  readonly query?: unknown;
  readonly family?: unknown;
  readonly tools?: unknown;
  readonly limit?: unknown;
};

/**
 * Canonical resolution of one activate_capabilities call: either an activated
 * capability snapshot (success contract of the descriptor) or a canonical
 * ToolExecutionFailure payload (F1 contract — silent failure is forbidden).
 */
export type ActivateCapabilitiesResolution =
  | {
    readonly status: 'activated';
    readonly query: string;
    readonly family: string | null;
    readonly activatedTools: string[];
    readonly recommendations: NaturalCapabilityDiscoveryRecommendation[];
    readonly intentCategory: NaturalCapabilityDiscoveryIntentCategory;
    readonly summary: string;
  }
  | {
    readonly status: 'failed';
    readonly failure: ToolExecutionFailure;
  };

/**
 * Validates and resolves an activate_capabilities call against the discovery
 * service. Shared by the registered runtime tool adapter and the native
 * tool-loop materialization flow so both surfaces enforce the exact same
 * contract:
 * - no query, family, or tools -> VALIDATION_ERROR failure;
 * - explicit family that maps to no governed capability -> NOT_FOUND failure;
 * - otherwise the discovery snapshot is returned for mid-turn activation.
 */
export function resolveActivateCapabilitiesCall(
  discoveryService: NaturalCapabilityDiscoveryService,
  args: ActivateCapabilitiesToolArgs,
): ActivateCapabilitiesResolution {
  const query = normalizeText(args.query);
  const family = normalizeText(args.family);
  const requestedTools = normalizeList(args.tools);
  const effectiveQuery = query || family;
  if (!effectiveQuery && requestedTools.length === 0) {
    return {
      status: 'failed',
      failure: buildToolExecutionFailure({
        error:
          'activate_capabilities requires a natural-language query, a capability family, or an explicit tools list.',
        code: 'VALIDATION_ERROR',
        operation: 'capability activation validation',
      }),
    };
  }
  const snapshot = discoveryService.discover({
    text: effectiveQuery,
    requestedTools,
  });
  // Tier-0 intrinsic meta-tools are always-on candidates in every snapshot, so
  // they must not count as "governed capability matched the family": an
  // explicit family is NOT_FOUND unless it maps to at least one real
  // (non-intrinsic) recommendation.
  const governedRecommendations = snapshot.recommendations.filter(
    (entry) => !entry.id.startsWith(INTRINSIC_CANDIDATE_ID_PREFIX),
  );
  if (family && !query && governedRecommendations.length === 0) {
    return {
      status: 'failed',
      failure: buildToolExecutionFailure({
        error: `Unknown capability family "${family}": no governed capability matched the requested family.`,
        code: 'NOT_FOUND',
        operation: 'capability activation',
        details: { requestedFamily: family },
      }),
    };
  }
  return {
    status: 'activated',
    query: effectiveQuery,
    family: family || null,
    activatedTools: snapshot.recommendedToolNames,
    recommendations: snapshot.recommendations,
    intentCategory: snapshot.intentCategory,
    summary: `Activated ${snapshot.recommendedToolNames.length} capability/tool(s) for intent: ${snapshot.intentCategory}.`,
  };
}

export function createActivateCapabilitiesToolDescriptor(
  discoveryService: NaturalCapabilityDiscoveryService,
): ActivateCapabilitiesToolDescriptor {
  return {
    name: 'activate_capabilities',
    description:
      'Dynamically discover and activate tools or MCP capabilities mid-turn based on semantic intent or explicit tool names.',
    category: 'agent-runtime',
    dangerLevel: 'safe',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description:
            'Natural language intent or capability name to discover and pull mid-turn into active agent context.',
        },
        family: {
          type: 'string',
          description:
            'Optional capability family or intent category (e.g. web-research, memory-recall, shell-execution). Alternative to query for machine-style activation.',
        },
        tools: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of specific tool names to activate immediately.',
        },
        limit: {
          type: 'number',
          description:
            'Optional maximum number of governed tools to materialize for the next native round (1-4, default 4).',
        },
      },
      required: ['query'],
    },
    execute: async (args: { query?: string; family?: string; tools?: string[]; limit?: number }) => {
      const resolution = resolveActivateCapabilitiesCall(discoveryService, args);
      if (resolution.status === 'failed') {
        throw new Error(resolution.failure.error);
      }
      return {
        activatedTools: resolution.activatedTools,
        recommendations: resolution.recommendations,
        intentCategory: resolution.intentCategory,
        summary: resolution.summary,
      };
    },
  };
}
