import { config } from '../../../shared/config/index.js';
import { ProviderFactory } from '../infrastructure/adapters/ProviderFactory.js';
import type { WorkspaceTaskKind, WorkspaceTaskSubtype } from '../../../shared/kernel/contracts/WorkspaceTaskKind.js';
import { LlmRoleRoutingService, formatRoleTelemetry } from '../infrastructure/llm/LlmRoleRoutingService.js';
import { TaskRouteService } from '../infrastructure/llm/TaskRouteService.js';
import type { TaskRouteEffort } from '../../../contracts/runtime/TaskRouteContract.js';
import { resolveProviderDefaultModel } from '../catalog/UniversalProviderCatalog.js';
import { logger } from '../../../logger.js';

export type WorkspaceLlmStrategy = {
  providerName: string;
  modelName?: string;
  allowFallback: boolean;
  fallbackOrder: string[];
  role?: 'default' | 'strong' | 'background' | 'planner' | 'executor';
  roleReason?: string;
  effort?: TaskRouteEffort | null;
  routeKey?: string | null;
};

type ResolveWorkspaceLlmStrategyOptions = {
  configuredProviderName?: string;
  isProviderUsable?: (name: string) => boolean;
  workspaceMemory?: Record<string, unknown> | null | undefined;
  roleScopeId?: string | null;
  forceStrong?: boolean | null;
  effortHigh?: boolean | null;
  role?: 'default' | 'strong' | 'background' | 'planner' | 'executor' | null;
  defaultFailed?: boolean | null;
};

export function resolveWorkspaceLlmStrategy(
  taskKind: WorkspaceTaskKind,
  taskSubtype: WorkspaceTaskSubtype,
  options: ResolveWorkspaceLlmStrategyOptions = {},
): WorkspaceLlmStrategy {
  const configured = String(options.configuredProviderName || config.llmProvider || '')
    .trim()
    .toLowerCase();
  const isProviderUsable = (name: string) => {
    const canonical = ProviderFactory.normalizeProviderName(name);
    if (!options.isProviderUsable) {
      return true;
    }
    return options.isProviderUsable(canonical) || (canonical === 'aigateway' && options.isProviderUsable('AIGateway'));
  };
  const learnedRecommendation = resolveLearnedWorkspaceLlmRecommendation(
    options.workspaceMemory,
    taskKind,
    taskSubtype,
  );
  const learnedProvider = ProviderFactory.normalizeProviderName(
    String(learnedRecommendation?.preferred_provider || ''),
  );

  // Only the user-configured provider plus explicit user fallback order — never invent vendors.
  const userFallbacks = Array.isArray((config as { echoLlmFallbackOrder?: string[] }).echoLlmFallbackOrder)
    ? (config as { echoLlmFallbackOrder?: string[] }).echoLlmFallbackOrder!
    : [];
  const candidates: string[] = [configured, ...userFallbacks];

  const ordered = Array.from(
    new Set(candidates.map((entry) => ProviderFactory.normalizeProviderName(entry)).filter(Boolean)),
  );
  const preferredCandidates =
    learnedProvider &&
    isProviderUsable(learnedProvider) &&
    (Number(learnedRecommendation?.success_count || 0) >= 2 || learnedRecommendation?.confidence === 'high')
      ? [learnedProvider, ...ordered.filter((entry) => entry !== learnedProvider)]
      : ordered;
  const primaryProvider = preferredCandidates.find((entry) => isProviderUsable(entry)) || configured;
  const fallbackOrder = ordered.filter((entry) => entry !== primaryProvider && isProviderUsable(entry));
  const baseModel =
    (primaryProvider === learnedProvider ? String(learnedRecommendation?.preferred_model || '').trim() : '') ||
    resolveWorkspaceModelStrategy(primaryProvider, taskKind, taskSubtype);

  let providerName = primaryProvider;
  let modelName = baseModel;
  let role: WorkspaceLlmStrategy['role'] = 'default';
  let roleReason = 'configured_stack';
  let effort: TaskRouteEffort | null = null;
  let routeKey: string | null = null;

  try {
    const roleService = new LlmRoleRoutingService();
    const scopeId = String(options.roleScopeId || 'global').trim() || 'global';
    const resolved = roleService.resolveRole(
      scopeId,
      {
        role: options.role,
        forceStrong: options.forceStrong === true,
        effortHigh: options.effortHigh === true,
        taskKind,
        defaultFailed: options.defaultFailed === true,
      },
      primaryProvider,
      baseModel,
      isProviderUsable,
    );
    providerName = resolved.providerName || primaryProvider;
    modelName = resolved.modelName || baseModel;
    role = resolved.role;
    roleReason = formatRoleTelemetry(resolved);
  } catch (error) { logger.debug('Roles optional if store unavailable.', error); }

  try {
    const routeScopeId = String(options.roleScopeId || 'global').trim() || 'global';
    const route = new TaskRouteService().resolveRoute(routeScopeId, taskKind, taskSubtype);
    if (route && isProviderUsable(route.binding.provider)) {
      providerName = ProviderFactory.normalizeProviderName(route.binding.provider);
      if (route.binding.model) {
        modelName = route.binding.model;
      }
      effort = route.binding.effort;
      routeKey = route.key;
      if (route.binding.role) {
        role = route.binding.role;
      }
      roleReason = `task_route:${route.key}`;
    }
  } catch (error) { logger.debug('Routes optional if store unavailable.', error); }

  return {
    providerName,
    modelName,
    allowFallback: fallbackOrder.length > 0,
    fallbackOrder,
    role,
    roleReason,
    effort,
    routeKey,
  };
}

export function resolveWorkspaceModelStrategy(
  providerName: string,
  taskKind: WorkspaceTaskKind,
  taskSubtype: WorkspaceTaskSubtype,
): string | undefined {
  if (taskKind === 'research' && taskSubtype === 'summarization') {
    if (providerName === 'gemini') {
      return pickModel(config.graphResearchSummaryModel, config.aiStudioModel, String(process.env.GEMINI_MODEL || ''));
    }

    return pickModel(config.graphResearchSummaryModel, getDefaultProviderModel(providerName));
  }

  if (taskKind === 'research' && (taskSubtype === 'comparison' || taskSubtype === 'web_research')) {
    return pickModel(config.graphResearchDeepModel, getDefaultProviderModel(providerName));
  }

  if (taskKind === 'code' && (taskSubtype === 'review' || taskSubtype === 'testing' || taskSubtype === 'debugging')) {
    return pickModel(config.graphCodeReasoningModel, getDefaultProviderModel(providerName));
  }

  if (taskKind === 'automation') {
    return pickModel(config.graphAutomationModel, getDefaultProviderModel(providerName));
  }

  return undefined;
}

function getDefaultProviderModel(providerName: string): string {
  return resolveProviderDefaultModel(providerName);
}

function pickModel(...candidates: Array<string | undefined>): string | undefined {
  for (const candidate of candidates) {
    const normalized = String(candidate || '').trim();
    if (normalized) {
      return normalized;
    }
  }

  return undefined;
}

type LearnedLlmRecommendation = {
  kind: WorkspaceTaskKind;
  subtype: WorkspaceTaskSubtype | 'general';
  preferred_provider: string;
  preferred_model: string | null;
  success_count: number;
  confidence: 'low' | 'medium' | 'high';
};

function resolveLearnedWorkspaceLlmRecommendation(
  workspaceMemory: Record<string, unknown> | null | undefined,
  taskKind: WorkspaceTaskKind,
  taskSubtype: WorkspaceTaskSubtype,
): LearnedLlmRecommendation | null {
  const subtypeRecommendations = Array.isArray(workspaceMemory?.task_subtype_llm_recommendations)
    ? workspaceMemory!.task_subtype_llm_recommendations as LearnedLlmRecommendation[]
    : [];
  const kindRecommendations = Array.isArray(workspaceMemory?.task_kind_llm_recommendations)
    ? workspaceMemory!.task_kind_llm_recommendations as LearnedLlmRecommendation[]
    : [];

  const subtypeRecommendation = subtypeRecommendations.find((entry) => {
    return (
      String(entry?.kind || '')
        .trim()
        .toLowerCase() === taskKind &&
      String(entry?.subtype || '')
        .trim()
        .toLowerCase() === taskSubtype
    );
  });
  if (subtypeRecommendation) {
    return subtypeRecommendation;
  }

  const kindRecommendation = kindRecommendations.find((entry) => {
    return (
      String(entry?.kind || '')
        .trim()
        .toLowerCase() === taskKind &&
      String(entry?.subtype || '')
        .trim()
        .toLowerCase() === 'general'
    );
  });

  return kindRecommendation || null;
}
