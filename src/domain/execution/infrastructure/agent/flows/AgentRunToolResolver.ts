import type { ToolDefinition } from '../../../../../providers/ILlmProvider.js';
import type { UniversalAgentRequest, UniversalAgentRun } from '../../../../../runtime/agent/UniversalAgentRuntimeTypes.js';
import type { UniversalAgentToolRuntime } from './AgentRunEchoHandsExecutor.js';
import type { AgentRunLlmRequestBuilder } from './AgentRunLlmRequestBuilder.js';
import type { RuntimePolicyBundle } from '../../../../../contracts/ProfileManifestContract.js';
import { ProfileEnforcementReceiptService } from '../../../../../domain/governance/infrastructure/policy/ProfileEnforcementReceiptService.js';
import { resolveAgentJudgmentOps } from '../../../application/agent-judgment-ports/AgentJudgmentResolver.js';
import { isSafeObservationTool, ToolEffectRegistry } from '../../../../../tools/governance/index.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../../../../security/AgentToolSecurityCatalog.js';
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
import { applyDynamicSchemaOverrides, isToolAvailable } from '../../../../../services/ToolAvailabilityService.js';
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
  COMPACT_TOOL_CATALOG_NAME,
  TOOL_PLANNER_NAME,
  type ToolCatalogState,
} from './AgentRunToolCallRepair.js';

export const MAX_EXPOSED_NATIVE_TOOLS = 12;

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
    const dynamicToolResults: ToolDefinition[] = [];
    definitions.filter((tool) => {
      if (this.toolRuntime?.hasTool && !this.toolRuntime.hasTool(tool.name)) return false;
      const aliases = resolveToolAliases(tool.name);
      const availabilityDecision = isToolAvailable(tool.name, pipelineContext);
      if (!availabilityDecision.available) return false;
      const dynamicTool = applyDynamicSchemaOverrides(tool.name, tool);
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
      const allowListMiss = profileDecision === 'blocked' && profileResult.reason === 'not-in-profile-allow-list';
      if (profileDecision === 'blocked' && !(isIntent && allowListMiss)) {
        return false;
      }
      if (
        profileDecision === 'requires_approval' &&
        !isApproved &&
        !isIntent &&
        !aliases.some((alias) => isProfileAlwaysExpose(exposureProfile, alias))
      ) {
        return false;
      }

      if (aliases.some((alias) => isDestructiveExposureTool(alias) || isDestructiveExposureTool(dynamicTool.name))) {
        if (!isApproved) {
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
        if (!this.shouldExposeWebSearch(run, request, aliases, requested, exposed)) {
          return false;
        }
        dynamicToolResults.push(dynamicTool);
        return true;
      }

      if (aliases.some((alias) => isSafeObservationTool(alias, this.toolEffectRegistry))) {
        dynamicToolResults.push(dynamicTool);
        return true;
      }

      if (aliases.some((alias) => isProfileAlwaysExpose(exposureProfile, alias))) {
        if (aliases.some((alias) => isWriteLikeExposureTool(alias))) {
          if (isApproved || this.securityAllowsWriteLikeExposure(dynamicTool.name)) {
            dynamicToolResults.push(dynamicTool);
            return true;
          }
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
      if (exposureMatch) dynamicToolResults.push(dynamicTool);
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

    const rankedTools = this.rankNativeTools(policyFilteredTools, run, request, exposureProfile);
    const syntheticTools = this.buildSyntheticToolDefinitions(rankedTools.length, maxExposedTools);
    const maxRealTools = Math.max(1, maxExposedTools - syntheticTools.length);
    const exposedTools =
      rankedTools.length > maxRealTools
        ? [...rankedTools.slice(0, maxRealTools), ...syntheticTools]
        : [...rankedTools, ...syntheticTools.filter(() => rankedTools.length > 1)];
    const uniqueTools = uniqueToolDefinitions(exposedTools);
    this.toolCatalogByRun.set(run.id, {
      allTools: uniqueToolDefinitions([...rankedTools, ...syntheticTools]),
      exposedToolNames: new Set(uniqueTools.map((tool) => tool.name)),
    });
    return uniqueTools;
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
  ): ToolDefinition[] {
    const requested = new Set((request.requestedTools || []).flatMap((tool) => resolveToolAliases(tool)));
    const intentNames = new Set(resolveIntentToolNames({ request, run }));
    return [...tools].sort((left, right) => scoreTool(right) - scoreTool(left));

    function scoreTool(tool: ToolDefinition): number {
      const name = tool.name.toLowerCase();
      let score = 0;
      if (requested.has(name)) score += 100;
      if (matchesIntentTools([name, ...resolveToolAliases(tool.name)], intentNames)) score += 200;
      score += rankingBoostForProfile(exposureProfile, name);
      return score;
    }
  }

  public buildSyntheticToolDefinitions(
    realToolCount: number,
    maxExposedTools: number = MAX_EXPOSED_NATIVE_TOOLS,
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
    if (realToolCount > maxExposedTools - 1) {
      tools.push({
        name: COMPACT_TOOL_CATALOG_NAME,
        description:
          'Search or describe the compact catalog of governed tools. A search can materialize matching tools for the next native tool round.',
        category: 'agent-runtime',
        dangerLevel: 'safe',
        requiresPermission: false,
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
  ): boolean {
    if (aliases.some((alias) => requested.has(alias))) {
      return true;
    }
    if (exposed.some((entry) => aliases.includes(entry.id.toLowerCase()))) {
      return true;
    }
    const metadata = {
      ...run.metadata,
      ...(request.metadata || {}),
    };
    return truthy(metadata.enableWebTools) || truthy(metadata.webSearchEnabled) || truthy(metadata.allowWebSearch);
  }
}
