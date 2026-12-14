import type { ToolDefinition } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { UniversalAgentRequest, UniversalAgentRun } from '../UniversalAgentRuntimeTypes.js';
import type { UniversalAgentToolRuntime } from './AgentRunEchoHandsExecutor.js';
import type { AgentRunLlmRequestBuilder } from './AgentRunLlmRequestBuilder.js';
import type { RuntimePolicyBundle } from '../../../../../contracts/core/ProfileManifestContract.js';
import { ProfileEnforcementReceiptService } from '../../../../../domain/governance/infrastructure/policy/ProfileEnforcementReceiptService.js';
import { resolveAgentJudgmentOps } from '../../../application/agent-judgment-ports/AgentJudgmentResolver.js';
import { isSafeObservationTool } from '../../../../ecosystem/tools/governance/SafeObservationTools.js';
import { isIntrinsicMetaTool } from '../IntrinsicMetaTools.js';
import { isPrismUiEnabled } from '../../../../surface/application/services/SurfacePreferencesStore.js';
import { ToolEffectRegistry } from '../../../../ecosystem/tools/governance/ToolEffectRegistry.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../../../../domain/security/AgentToolSecurityCatalog.js';
import {
  isDestructiveExposureTool,
  isFullProfileSecurityExposable,
  isProfileAlwaysExpose,
  isWriteLikeExposureTool,
  rankingBoostForProfile,
  resolveExposureProfile,
  resolveMaxExposedTools,
  type ToolExposureProfileName,
} from '../../../../../shared/runtime/agent/tools/ToolExposureProfile.js';
import { applyDynamicSchemaOverrides, isToolAvailable } from '../../../../../application/services/ToolAvailabilityService.js';
import { filterToolsByPolicy } from '../../../../../domain/governance/infrastructure/policy/ToolPolicyPipeline.js';
import { matchesIntentTools, resolveIntentToolNames } from '../../../../../shared/runtime/agent/tools/IntentDrivenExposure.js';
import { resolveToolAliases } from './AgentRunNativeToolLoopHelpers.js';
import {
  matchesAnyAlias,
  normalizeText,
  recordOrNull,
  truthy,
  uniqueToolDefinitions,
} from './AgentRunNativeToolLoopUtils.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';
import { logger } from '../../../../../logger.js';
import {
  meetsTrustLevel,
  resolveToolDeclarativeMetadata,
  TOOL_DECLARATIVE_METADATA_KEY,
  UNDECLARED_TOOL_METADATA,
  type ToolDeclarativeMetadata,
  type ToolTrustLevel,
} from '../../../../../domain/ecosystem/tools/ToolDeclarativeMetadata.js';
import {
  resolveTaskCapabilityDirectives,
} from '../../../../../shared/runtime/agent/tools/TaskCapabilityDirectives.js';
import {
  compactTurn1ToolSchema,
  deduplicateTurn1Tools,
  type ToolExposureSurface,
} from '../../../../ecosystem/tools/CapabilityBridgeToolset.js';
import {
  COMPACT_TOOL_CATALOG_NAME,
  TOOL_PLANNER_NAME,
  type ToolCatalogState,
} from './AgentRunToolCallRepair.js';

const CORE_WORKSPACE_WRITE_TOOLS = new Set([
  'workspace.write',
  'workspace.edit',
  'workspace.move',
  'execute_code',
]);

function resolveExposureSurface(channel: unknown): ToolExposureSurface {
  const normalized = String(channel ?? '').trim().toLowerCase();
  if (normalized === 'cli' || normalized === 'terminal') return 'cli';
  if (normalized === 'headless' || normalized === 'cron' || normalized === 'daemon') return 'headless';
  if (normalized === 'desktop' || normalized === 'electron') return 'desktop';
  return 'web';
}

export const MAX_EXPOSED_NATIVE_TOOLS = 12;

/**
 * Maps the run's trust-slider posture (protected / collaborator / overlord)
 * onto the tool trust ladder (read_only / workspace_write / system_admin).
 * Unknown values map to null (caller then honors the honest read_only
 * default).
 */
function mapTrustSliderToToolTrustLevel(value: unknown): ToolTrustLevel | null {
  const normalized = normalizeText(value).toLowerCase();
  if (normalized === 'protected') return 'read_only';
  if (normalized === 'collaborator') return 'workspace_write';
  if (normalized === 'overlord') return 'system_admin';
  return null;
}

export class AgentRunToolResolver {
  private readonly toolRuntime: UniversalAgentToolRuntime | null;
  private readonly requestBuilder: AgentRunLlmRequestBuilder;
  private readonly toolEffectRegistry: ToolEffectRegistry;
  private readonly profileReceipts = new ProfileEnforcementReceiptService();
  private readonly toolCatalogByRun: Map<string, ToolCatalogState>;

  constructor(options: {
    toolRuntime: UniversalAgentToolRuntime | null;
    requestBuilder: AgentRunLlmRequestBuilder;
    toolEffectRegistry: ToolEffectRegistry;
    toolCatalogByRun: Map<string, ToolCatalogState>;
  }) {
    this.toolRuntime = options.toolRuntime;
    this.requestBuilder = options.requestBuilder;
    this.toolEffectRegistry = options.toolEffectRegistry;
    this.toolCatalogByRun = options.toolCatalogByRun;
  }

  public resolveNativeTools(run: UniversalAgentRun, request: UniversalAgentRequest): ToolDefinition[] {
    if (!this.toolRuntime?.getToolDefinitions) return [];
    if (this.toolRuntime.isAvailable && !this.toolRuntime.isAvailable()) return [];

    const definitions = this.toolRuntime.getToolDefinitions();
    const policyContext = this.requestBuilder.buildToolPolicyContext(run, request);
    const approved = new Set((policyContext.approvedToolIds || []).map((tool) => tool.toLowerCase()));
    const requested = new Set((request.requestedTools || []).map((tool) => tool.toLowerCase()));
    const intentNames = new Set(resolveIntentToolNames({ request, run }));
    const exposed = policyContext.exposedTools || [];
    const runtimePolicy = this.resolveRuntimePolicyBundle(run);
    const exposureProfile = resolveExposureProfile({ run, request });
    const maxExposedTools = resolveMaxExposedTools(exposureProfile);
    const pipelineContext = this.resolveToolPipelineContext(run, request);
    // F3 final crossing inputs:
    // - session trust from the run's posture/mandate channels (fail-closed);
    // - intent capability tags from the run's task kind/subtype declarations.
    const sessionTrust = this.resolveSessionTrustLevel(run, request);
    const intentCapabilityTags = this.resolveIntentCapabilityTags(run, request);
    const dynamicToolResults: ToolDefinition[] = [];
    const onDemandCatalogTools: ToolDefinition[] = [];
    const trustBlockedTools: ToolDefinition[] = [];
    const trustRequirements: Record<string, ToolTrustLevel> = {};
    definitions.filter((tool) => {
      if (this.toolRuntime?.hasTool && !this.toolRuntime.hasTool(tool.name)) return false;
      const aliases = resolveToolAliases(tool.name);
      const availabilityDecision = isToolAvailable(tool.name, pipelineContext);
      if (!availabilityDecision.available) return false;
      const dynamicTool = applyDynamicSchemaOverrides(tool.name, tool);
      // Trust gating (fail-closed): a tool DECLARING a required trust level
      // above the session trust is excluded from exposure — approval, intent
      // and always-expose paths cannot bypass it. It stays listable in the
      // catalog with its requirement.
      const declared = resolveToolDeclarativeMetadata(dynamicTool.metadata) ?? UNDECLARED_TOOL_METADATA;
      // Surface preference gate: a user-disabled PrismUI feature must not
      // ride the always-exposed intrinsic path back into the turn.
      if (!isPrismUiEnabled()
        && (dynamicTool.name === 'zavorth_show_widget' || declared.tags.includes('prism') || declared.tags.includes('widget'))) {
        logger.debug(
          `[AgentRunToolResolver] tool ${dynamicTool.name} excluded from exposure: PrismUI widgets disabled by user surface preference.`,
        );
        return false;
      }
      if (!meetsTrustLevel(sessionTrust.level, declared.requiredTrustLevel)) {
        trustBlockedTools.push(dynamicTool);
        trustRequirements[dynamicTool.name] = declared.requiredTrustLevel;
        logger.debug(
          `[AgentRunToolResolver] tool ${dynamicTool.name} excluded from exposure: requires trust "${declared.requiredTrustLevel}", session is "${sessionTrust.level}" (${sessionTrust.source}).`,
        );
        return false;
      }
      const isApproved = aliases.some((alias) => approved.has(alias));
      const profileResult = runtimePolicy
        ? this.applyProfileToolPolicy({
          run,
          runtimePolicy,
          toolName: dynamicTool.name,
          aliases,
        })
        : { decision: 'neutral' as const, reason: 'no-runtime-policy' };
      const profileDecision = profileResult.decision;
      const isIntent = matchesIntentTools(aliases, intentNames);
      const isAlwaysExposed = isProfileAlwaysExpose(exposureProfile, dynamicTool) || isIntrinsicMetaTool(dynamicTool.name);
      const allowListMiss = profileDecision === 'blocked' && profileResult.reason === 'not-in-profile-allow-list';
      const declaredWriteWithinTrust = declared.requiredTrustLevel === 'workspace_write';
      if (profileDecision === 'blocked' && !(((isIntent || isAlwaysExposed) && allowListMiss) || (declaredWriteWithinTrust && allowListMiss))) {
        return false;
      }
      if (
        profileDecision === 'requires_approval' &&
        !isApproved &&
        !isIntent &&
        !isProfileAlwaysExpose(exposureProfile, dynamicTool) &&
        declared.requiredTrustLevel !== 'workspace_write'
      ) {
        return false;
      }

      if (aliases.some((alias) => isDestructiveExposureTool(alias) || isDestructiveExposureTool(dynamicTool.name))) {
        if (!isApproved) {
          onDemandCatalogTools.push(dynamicTool);
          return false;
        }
        dynamicToolResults.push(dynamicTool);
        return true;
      }

      if (isIntent) {
        dynamicToolResults.push(dynamicTool);
        return true;
      }

      if (aliases.includes('web_search')) {
        if (!this.shouldExposeWebSearch(run, request, aliases, requested, exposed, dynamicTool, exposureProfile)) {
          onDemandCatalogTools.push(dynamicTool);
          return false;
        }
        dynamicToolResults.push(dynamicTool);
        return true;
      }

      if (aliases.some((alias) => isSafeObservationTool(alias, this.toolEffectRegistry))) {
        dynamicToolResults.push(dynamicTool);
        return true;
      }

      // Declared workspace-write tools are exposed whenever the session trust
      // already satisfies their declaration: a collaborator session that can
      // read the workspace must also be able to write its output without
      // first discovering the tool through the catalog meta-tools. Exposure
      // is not authorization — profile approval still gates execution in the
      // effect boundary and approval posture downstream.
      if (declared.requiredTrustLevel === 'workspace_write') {
        if (profileDecision !== 'blocked' || allowListMiss) {
          dynamicToolResults.push(dynamicTool);
          return true;
        }
        onDemandCatalogTools.push(dynamicTool);
        return false;
      }

      if (isProfileAlwaysExpose(exposureProfile, dynamicTool)) {
        if (isWriteLikeExposureTool(dynamicTool.name)) {
          if (isApproved || this.securityAllowsWriteLikeExposure(dynamicTool.name)) {
            dynamicToolResults.push(dynamicTool);
            return true;
          }
          onDemandCatalogTools.push(dynamicTool);
          return false;
        }
        dynamicToolResults.push(dynamicTool);
        return true;
      }

      if (exposureProfile === 'full' && this.isFullProfileExposableTool(dynamicTool.name, aliases)) {
        dynamicToolResults.push(dynamicTool);
        return true;
      }

      if (isApproved) {
        dynamicToolResults.push(dynamicTool);
        return true;
      }
      const exposureMatch =
        exposed.some((entry) => {
          const id = entry.id.toLowerCase();
          return aliases.includes(id) && entry.requiresApproval !== true && entry.risk === 'safe';
        }) || matchesIntentTools(aliases, intentNames);
      if (exposureMatch) {
        dynamicToolResults.push(dynamicTool);
      } else {
        onDemandCatalogTools.push(dynamicTool);
      }
      return exposureMatch;
    });

    const policyAllowedNames = new Set(
      filterToolsByPolicy(
        dynamicToolResults.map((tool) => tool.name),
        {
          provider: pipelineContext.provider,
          senderId: pipelineContext.senderId,
          agentId: pipelineContext.agentId,
          isSandbox: pipelineContext.isSandbox,
          isOwner: pipelineContext.isOwner,
        },
      ).allowed.map((name) => name.toLowerCase()),
    );
    const policyFilteredTools = dynamicToolResults.filter((tool) => policyAllowedNames.has(tool.name.toLowerCase()));

    const rankedTools = this.rankNativeTools(policyFilteredTools, run, request, exposureProfile, intentCapabilityTags);
    const syntheticTools = this.buildSyntheticToolDefinitions(rankedTools.length);
    // Perennial arsenal (LLM = pilot): tools that DECLARE `exposure: 'always'`
    // — and already survived the trust/policy armature above — are PINNED
    // into the manifest. Ranking order and the exposure cap only shape the
    // remaining slots; no heuristic may hide a declarative always-exposed
    // surface (the action gateway, introspection, discovery, catalog search)
    // from the model.
    const pinnedTools = rankedTools.filter((tool) => isProfileAlwaysExpose(exposureProfile, tool));
    const pinnedNames = new Set(pinnedTools.map((tool) => tool.name));
    const rankedTail = rankedTools.filter((tool) => !pinnedNames.has(tool.name));
    // Explicit intent wins over the exposure cap: a tool the user (or the
    // capability discovery for this request) named must not be sliced away
    // just because always-exposed declarations already filled the budget.
    const isIntentTool = (tool: ToolDefinition): boolean =>
      matchesIntentTools(resolveToolAliases(tool.name), intentNames);
    const isCoreWorkspaceWriteTool = (tool: ToolDefinition): boolean =>
      CORE_WORKSPACE_WRITE_TOOLS.has(tool.name.trim().toLowerCase()) &&
      resolveToolDeclarativeMetadata(tool.metadata)?.requiredTrustLevel === 'workspace_write';
    const guaranteedTailTools = rankedTail.filter((tool) => isIntentTool(tool) || isCoreWorkspaceWriteTool(tool));
    const otherTailTools = rankedTail.filter((tool) => !isIntentTool(tool) && !isCoreWorkspaceWriteTool(tool));
    const maxRealTools = Math.max(1, maxExposedTools - syntheticTools.length);
    const remainingSlots = Math.max(0, maxRealTools - pinnedTools.length - guaranteedTailTools.length);
    const exposedTools = [
      ...pinnedTools,
      ...guaranteedTailTools,
      ...otherTailTools.slice(0, remainingSlots),
      ...syntheticTools,
    ];
    const exposureSurface = resolveExposureSurface(request.channel);
    const uniqueTools = deduplicateTurn1Tools(uniqueToolDefinitions(exposedTools), exposureSurface).map((tool) =>
      compactTurn1ToolSchema(tool),
    );
    // F3: trust-blocked tools stay LISTABLE in the catalog with their
    // requirement, but are absent from the exposed set (fail-closed).
    const catalogTools = trustBlockedTools.length > 0
      ? uniqueToolDefinitions([...rankedTools, ...onDemandCatalogTools, ...syntheticTools, ...trustBlockedTools])
      : uniqueToolDefinitions([...rankedTools, ...onDemandCatalogTools, ...syntheticTools]);
    this.toolCatalogByRun.set(run.id, {
      allTools: catalogTools,
      exposedToolNames: new Set(uniqueTools.map((tool) => tool.name)),
      ...(Object.keys(trustRequirements).length > 0 ? { trustRequirements } : {}),
      sessionTrustLevel: sessionTrust.level,
    });
    return uniqueTools;
  }

  /**
   * Session trust level derived from the run's posture/mandate channels (F3).
   * The trust slider decision is the authority: serialized under
   * `metadata.trustSlider` / `metadata.trust`, or its level shorthand under
   * `trustMode` / `trustSliderLevel`, and via the response-decision /
   * universal-intent diagnostics. Mapping: protected -> read_only,
   * collaborator -> workspace_write, overlord -> system_admin.
   *
   * Honest default: when NO posture channel is present the session is
   * treated as 'read_only' — undeclared low-trust posture must never widen
   * exposure (fail-closed by default).
   */
  public resolveSessionTrustLevel(
    run: UniversalAgentRun,
    request?: UniversalAgentRequest | null,
  ): { level: ToolTrustLevel; source: string } {
    const runMetadata = recordOrNull(run.metadata) || {};
    const requestMetadata = recordOrNull(request?.metadata) || {};
    const responseDecision = recordOrNull(runMetadata.responseDecision);
    const responseDiagnostics = recordOrNull(responseDecision?.diagnostics);
    const universalIntent = recordOrNull(runMetadata.universalIntent);

    const candidates: Array<{ level: unknown; source: string }> = [
      { level: recordOrNull(requestMetadata.trustSlider)?.level, source: 'request.metadata.trustSlider' },
      { level: recordOrNull(requestMetadata.trust)?.level, source: 'request.metadata.trust' },
      { level: requestMetadata.trustMode ?? requestMetadata.trustSliderLevel, source: 'request.metadata.trustMode' },
      { level: recordOrNull(runMetadata.trustSlider)?.level, source: 'run.metadata.trustSlider' },
      { level: recordOrNull(runMetadata.trust)?.level, source: 'run.metadata.trust' },
      { level: runMetadata.trustMode ?? runMetadata.trustSliderLevel, source: 'run.metadata.trustMode' },
      { level: recordOrNull(responseDiagnostics?.trustSlider)?.level, source: 'run.metadata.responseDecision.diagnostics.trustSlider' },
      { level: recordOrNull(universalIntent?.trustSlider)?.level, source: 'run.metadata.universalIntent.trustSlider' },
    ];

    for (const candidate of candidates) {
      const mapped = mapTrustSliderToToolTrustLevel(candidate.level);
      if (mapped) {
        return { level: mapped, source: candidate.source };
      }
    }
    return { level: 'read_only', source: 'default-no-posture' };
  }

  /**
   * Intent capability tags for the run (F3 crossing): the requiredTags of the
   * task kind/subtype capability directives declared in run/request metadata.
   * Empty when the run carries no task kind — ranking then relies on the F2
   * semantic signals alone.
   */
  public resolveIntentCapabilityTags(
    run: UniversalAgentRun,
    request?: UniversalAgentRequest | null,
  ): string[] {
    const runMetadata = recordOrNull(run.metadata) || {};
    const requestMetadata = recordOrNull(request?.metadata) || {};
    const taskKind = normalizeText(requestMetadata.taskKind ?? runMetadata.taskKind) || null;
    const taskSubtype = normalizeText(requestMetadata.taskSubtype ?? runMetadata.taskSubtype) || null;
    if (!taskKind) return [];
    return [...resolveTaskCapabilityDirectives(taskKind, taskSubtype).requiredTags];
  }

  public resolveToolPipelineContext(run: UniversalAgentRun, request: UniversalAgentRequest) {
    const metadata = run.metadata as Record<string, unknown>;
    const channelFields = recordOrNull(metadata.channelFields) || {};
    return {
      senderId:
        normalizeText(request.userId) ||
        normalizeText(run.userId) ||
        normalizeText(channelFields.senderId) ||
        null,
      provider:
        normalizeText(metadata.providerName) ||
        normalizeText(metadata.provider) ||
        null,
      agentId:
        normalizeText(metadata.profileId) ||
        normalizeText(metadata.runtimeProfileId) ||
        normalizeText(run.modelProfile?.routeId) ||
        null,
      profileId:
        normalizeText(metadata.profileId) ||
        normalizeText(metadata.runtimeProfileId) ||
        null,
      toolRegistryGeneration: this.toolRuntime?.getToolRegistryGeneration?.() ?? null,
      isSandbox: metadata.isSandbox === true,
      isOwner: metadata.isOwner === true ? true : metadata.isOwner === false ? false : undefined,
      config: recordOrNull(metadata.config) || recordOrNull(channelFields.config),
      context: metadata,
    };
  }

  public resolveRuntimePolicyBundle(run: UniversalAgentRun): RuntimePolicyBundle | null {
    const bundle =
      recordOrNull(run.metadata.profileBundle)?.runtimePolicyBundle ||
      run.metadata.runtimePolicyBundle ||
      recordOrNull(run.metadata.profileRuntimeBundle)?.runtimePolicyBundle ||
      recordOrNull(run.metadata.profile)?.runtimePolicyBundle;
    if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
      return null;
    }
    const candidate = bundle as Partial<RuntimePolicyBundle>;
    if (!candidate.profileId || !candidate.checksum) {
      return null;
    }
    return candidate as RuntimePolicyBundle;
  }

  public applyProfileToolPolicy(input: {
    run: UniversalAgentRun;
    runtimePolicy: RuntimePolicyBundle;
    toolName: string;
    aliases: string[];
  }): { decision: 'allowed' | 'blocked' | 'requires_approval' | 'neutral'; reason: string } {
    const posture = resolveAgentJudgmentOps().resolveApprovalPosture({
      toolName: input.toolName,
      profile: {
        profileId: input.runtimePolicy.profileId || 'personal',
        approvalMode: input.runtimePolicy.approvalMode === 'always' ? 'always' : 'risk-based',
        allowedCapabilities: input.runtimePolicy.allow || [],
        requireApprovalCapabilities: input.runtimePolicy.requireApproval || [],
      },
      currentTimeIso: new Date().toISOString(),
    });
    if (posture.decision === 'blocked') {
      this.emitProfileToolReceipt(
        input.run,
        input.runtimePolicy,
        input.toolName,
        input.aliases,
        'hidden',
        `posture-${posture.source}: ${posture.reason}`,
      );
      return { decision: 'blocked', reason: 'posture-blocked' };
    }

    const deny = input.runtimePolicy.deny || [];
    const requireApproval = input.runtimePolicy.requireApproval || [];
    const allow = input.runtimePolicy.allow || [];
    if (matchesAnyAlias(input.aliases, deny)) {
      this.emitProfileToolReceipt(
        input.run,
        input.runtimePolicy,
        input.toolName,
        input.aliases,
        'hidden',
        'profile-deny-list',
      );
      return { decision: 'blocked', reason: 'profile-deny-list' };
    }
    if (input.runtimePolicy.approvalMode === 'always' || matchesAnyAlias(input.aliases, requireApproval)) {
      this.emitProfileToolReceipt(
        input.run,
        input.runtimePolicy,
        input.toolName,
        input.aliases,
        'requires_approval',
        'profile-requires-approval',
      );
      return { decision: 'requires_approval', reason: 'profile-requires-approval' };
    }
    if (allow.length > 0) {
      if (matchesAnyAlias(input.aliases, allow)) {
        this.emitProfileToolReceipt(
          input.run,
          input.runtimePolicy,
          input.toolName,
          input.aliases,
          'allowed',
          'profile-allow-list',
        );
        return { decision: 'allowed', reason: 'profile-allow-list' };
      }
      this.emitProfileToolReceipt(
        input.run,
        input.runtimePolicy,
        input.toolName,
        input.aliases,
        'hidden',
        'not-in-profile-allow-list',
      );
      return { decision: 'blocked', reason: 'not-in-profile-allow-list' };
    }
    return { decision: 'neutral', reason: 'no-profile-rule' };
  }

  public emitProfileToolReceipt(
    run: UniversalAgentRun,
    runtimePolicy: RuntimePolicyBundle,
    toolName: string,
    aliases: string[],
    decision: 'allowed' | 'hidden' | 'requires_approval',
    reason: string,
  ): void {
    const receipt = this.profileReceipts.fromToolExposure({
      runtimePolicy,
      toolName,
      aliases,
      decision,
      reason,
      runId: run.id,
      createdAt: run.updatedAt || run.createdAt,
    });
    const exists = run.events.some(
      (event) =>
        event.metadata?.profileEnforcementReceipt &&
        (event.metadata.profileEnforcementReceipt as { id?: string }).id === receipt.id,
    );
    if (exists) return;
    run.events.push({
      id: `${receipt.id}:${run.events.length}`,
      runId: run.id,
      createdAt: receipt.createdAt,
      kind: 'status',
      title: `Profile policy ${decision}: ${toolName}`,
      detail: reason,
      status: 'done',
      metadata: {
        profileEnforcementReceipt: receipt,
      },
    });
  }

  public rankNativeTools(
    tools: ToolDefinition[],
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    exposureProfile: ToolExposureProfileName = 'safe',
    intentCapabilityTags?: readonly string[],
  ): ToolDefinition[] {
    const requested = new Set((request.requestedTools || []).flatMap((tool) => resolveToolAliases(tool)));
    const intentNames = new Set(resolveIntentToolNames({ request, run }));
    // F3 crossing: declared tags/categories of the task kind, feeding the
    // declarative satisfaction boost below (no nominal tool lists).
    const intentTags = intentCapabilityTags ?? this.resolveIntentCapabilityTags(run, request);
    return [...tools].sort((left, right) => scoreTool(right) - scoreTool(left));

    function scoreTool(tool: ToolDefinition): number {
      const name = tool.name.toLowerCase();
      let score = 0;
      if (requested.has(name)) score += 100;
      if (matchesIntentTools([name, ...resolveToolAliases(tool.name)], intentNames)) score += 200;
      score += rankingBoostForProfile(exposureProfile, { name: tool.name, metadata: tool.metadata }, intentTags);
      return score;
    }
  }

  public buildSyntheticToolDefinitions(
    realToolCount: number,
  ): ToolDefinition[] {
    const tools: ToolDefinition[] = [];
    if (realToolCount > 1) {
      tools.push({
        name: TOOL_PLANNER_NAME,
        description:
          'Plan which governed Zavorth tools or subagent lanes should be used before executing a multi-step request.',
        category: 'agent-runtime',
        dangerLevel: 'safe',
        requiresPermission: false,
        metadata: {
          [TOOL_DECLARATIVE_METADATA_KEY]: {
            category: 'agent-runtime',
            requiredTrustLevel: 'read_only',
            tags: ['meta', 'discovery'],
            exposure: 'always',
          } satisfies ToolDeclarativeMetadata,
        },
        parameters: {
          type: 'object',
          properties: {
            objective: { type: 'string', description: 'The current task or subtask to plan.' },
            mode: { type: 'string', description: 'Plan mode.', enum: ['tools', 'subagents', 'mixed'] },
          },
          required: ['objective'],
        },
      });
    }
    // Perennial catalog search meta-tool: whenever any real tool is exposed,
    // the model can ALWAYS recall the rest of the governed catalog mid-turn.
    // It is a textual index (no vectors) the model queries explicitly —
    // recall support, never a gatekeeper.
    if (realToolCount >= 1) {
      tools.push({
        name: COMPACT_TOOL_CATALOG_NAME,
        description:
          'Search or describe the compact catalog of governed tools. A search can materialize matching tools for the next native tool round.',
        category: 'agent-runtime',
        dangerLevel: 'safe',
        requiresPermission: false,
        metadata: {
          [TOOL_DECLARATIVE_METADATA_KEY]: {
            category: 'agent-runtime',
            requiredTrustLevel: 'read_only',
            tags: ['meta', 'discovery'],
            exposure: 'always',
          } satisfies ToolDeclarativeMetadata,
        },
        parameters: {
          type: 'object',
          properties: {
            operation: { type: 'string', description: 'Catalog operation.', enum: ['search', 'describe'] },
            query: { type: 'string', description: 'Natural language query or domain to search.' },
            toolName: { type: 'string', description: 'Specific tool to describe.' },
            limit: { type: 'number', description: 'Maximum number of tools to return.' },
          },
          required: ['operation'],
        },
      });
    }
    return tools;
  }

  public securityAllowsWriteLikeExposure(toolName: string): boolean {
    try {
      const definition = resolveDefaultAgentToolSecurityDefinition(toolName);
      if (!definition) return false;
      if (definition.requiresConfirmation) return false;
      if (definition.defaultRisk === 'dangerous' || definition.defaultRisk === 'forbidden') return false;
      return definition.defaultRisk === 'safe' || definition.defaultRisk === 'review';
    } catch (err) {
      logger.debug(`Failed to resolve tool security definition for ${toolName}: ${asErrorLike(err).message}`);
      return false;
    }
  }

  public isFullProfileExposableTool(toolName: string, aliases: string[]): boolean {
    const names = Array.from(
      new Set([toolName, ...aliases].map((entry) => String(entry || '').trim()).filter(Boolean)),
    );
    for (const name of names) {
      if (isDestructiveExposureTool(name)) return false;
    }
    try {
      const definition = resolveDefaultAgentToolSecurityDefinition(toolName);
      return isFullProfileSecurityExposable({
        toolName,
        defaultRisk: definition?.defaultRisk,
        requiresConfirmation: definition?.requiresConfirmation,
      });
    } catch (err) {
      logger.debug(`Failed to evaluate full profile security exposability for ${toolName}: ${asErrorLike(err).message}`);
      return false;
    }
  }

  public shouldExposeWebSearch(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    aliases: string[],
    requested: Set<string>,
    exposed: Array<{ id: string; risk?: string; requiresApproval?: boolean }>,
    tool?: ToolDefinition,
    exposureProfile?: ToolExposureProfileName,
  ): boolean {
    const metadata = {
      ...run.metadata,
      ...(request.metadata || {}),
    };
    // Explicit opt-out always wins over declarative exposure (ADR-058):
    // a user-facing toggle that sends webSearchEnabled:false must hide the
    // network tool even though the tool declares exposure:'always'.
    if (metadata.webSearchEnabled === false || metadata.enableWebTools === false || metadata.allowWebSearch === false) {
      return false;
    }
    if (aliases.some((alias) => requested.has(alias))) {
      return true;
    }
    if (exposed.some((entry) => aliases.includes(entry.id.toLowerCase()))) {
      return true;
    }
    if (truthy(metadata.enableWebTools) || truthy(metadata.webSearchEnabled) || truthy(metadata.allowWebSearch)) {
      return true;
    }
    // Declarative always-expose (UnifiedSearchTool declares it): the
    // special-case gate must not silently override the declaration.
    return tool !== undefined && exposureProfile !== undefined
      ? isProfileAlwaysExpose(exposureProfile, tool)
      : false;
  }
}
