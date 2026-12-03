import { config, getModelForProvider } from '../../../shared/config/index.js';
import { EchoExecutionBoundaryService } from '../infrastructure/ExecutionBoundaryService.js';
import { CapabilityCatalogService } from '../../ecosystem/infrastructure/CapabilityCatalogService.js';
import {
  ZavorthWatchModeControlPlaneService,
  type ZavorthWatchModeControlPlaneSnapshot,
} from '../../../application/services/ZavorthWatchModeControlPlaneService.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

import { buildCanonicalRunContext } from '../../../contracts/runtime/ExecutionLifecycleContract.js';
import path from 'path';
import {
  createBoundaryCorrelation,
  type ZavorthBoundaryCorrelation,
} from '../../../contracts/core/InternalBoundaryContract.js';

import { DEFAULT_ECHO_LLM_FALLBACK_ORDER } from '../../../shared/config/sections/providerConfig.js';
import { getDefaultCapabilityRegistry, type CapabilityRegistry } from '../../../capabilities/CapabilityRegistry.js';
import { createDefaultInternalControlPlaneApi, type InternalControlPlaneApiPort } from '../../../contracts/core/InternalControlPlanePort.js';
import { ZavorthToolRuntimeOrchestrator } from '../../ecosystem/tool-runtime/orchestrator/ZavorthToolRuntimeOrchestrator.js';
import { SmartDecisionAdvisor } from '../../governance/infrastructure/approvals/SmartDecisionAdvisor.js';
import { PeerReviewAdvisoryService } from '../infrastructure/agent/advisory/PeerReviewAdvisoryService.js';
import { getAgentPermissionService } from '../../governance/infrastructure/permissions/AgentPermissionService.js';
import type {
  ProfileAccessGate,
  ProfileAccessGateInput,
  ProfileAccessGateResult,
} from '../../ecosystem/tool-runtime/tools/browser/ProfileAccessGateContract.js';
import { LlmRuntimeService } from '../../providers/infrastructure/llm/LlmRuntimeService.js';
import {
  ZavorthProactivePermissionService,
  type PermissionRequest,
} from './ZavorthProactivePermissionService.js';

import { ExecutionLedgerService } from '../infrastructure/ExecutionLedgerService.js';
import { PendingExecutionStoreService } from '../infrastructure/PendingExecutionStoreService.js';
import {
  estimateTtsCostUsd,
  VoiceTelemetryService,
  type EchoVoiceMetricsSnapshot,
} from '../../observability/infrastructure/VoiceTelemetryService.js';

import { CapabilitySurfaceStateService } from '../../ecosystem/application/CapabilitySurfaceStateService.js';
import {
  SpeechSynthesisService,
} from '../../surface/application/SpeechSynthesisService.js';

import { EchoExecutionLoop } from './EchoExecutionLoop.js';
import { safeFetch } from '../../security/SafeFetchService.js';

import type { ToolDefinition } from '../../providers/domain/ports/ILanguageModelProvider.js';
import type { IZavorthTool, ToolCategory } from '../../ecosystem/tool-runtime/types/IZavorthTool.js';
import type {
  EchoExecutionEntry,
  EchoPhysicalSignalRecord,
  EchoPermissionResolutionResult,
  EchoPermissionResolverContext,
  EchoResult,
  EchoSnapshot,
  EchoToolCall,
  EchoWatchModeSurfaceSnapshot,
} from '../../ecosystem/tool-runtime/types/ToolRuntimeTypes.js';
import type {
  ZavorthEchoRuntime,
  EchoSurfaceOptions,
} from './ZavorthToolRuntimeServiceTypes.js';

import {
  asSpeechFailure,
  asSpeechSuccess,
  extractCorrelation,
  normalizeResolverContext,
  normalizeSurfaceOptions,
  optionalText,
  resolveEchoRuntimeFile,
  text,
} from './ZavorthToolRuntimeServiceSupport.js';
import { asErrorLike } from '../../../utils/errorLike.js';

/**
 * High-level Echo pipeline service used by the zavorthControl and the voice agent.
 * The public API remains stable while execution, permissions and snapshots
 * are re-anchored in the canonical internal boundaries.
 */
export class ZavorthEchoService {
  private readonly orchestrator: ZavorthToolRuntimeOrchestrator;
  private readonly llmRuntime: LlmRuntimeService;
  private readonly permissions: ZavorthProactivePermissionService;
  private readonly pendingExecutions: PendingExecutionStoreService;
  private readonly executionBoundary: EchoExecutionBoundaryService;
  private readonly executionLedger: ExecutionLedgerService;
  private readonly voiceTelemetry: VoiceTelemetryService;
  private readonly speechSynthesisService: Pick<SpeechSynthesisService, 'synthesize'>;
  private readonly capabilityRegistry: CapabilityRegistry;
  private readonly capabilityCatalog: CapabilityCatalogService;
  private readonly capabilitySurfaceState: CapabilitySurfaceStateService;
  private readonly controlPlanes: InternalControlPlaneApiPort;
  private readonly watchModeControlPlane: Pick<ZavorthWatchModeControlPlaneService, 'buildSnapshot'> | null;
  private readonly llmFallbackOrder: string[];
  private readonly executionLoop: EchoExecutionLoop;

  constructor(runtime: ZavorthEchoRuntime = {}) {
    this.llmRuntime = new LlmRuntimeService(runtime.llmProvider);
    this.llmFallbackOrder = this.normalizeLlmFallbackOrder(runtime.llmFallbackOrder || config.echoLlmFallbackOrder);
    this.permissions = runtime.permissionService || new ZavorthProactivePermissionService({
      filePath: this.resolveDefaultRuntimeFile('echo-permissions.json'),
    });
    this.pendingExecutions = runtime.pendingExecutionStore || new PendingExecutionStoreService({
      filePath: this.resolveDefaultRuntimeFile('echo-pending-executions.json'),
    });
    const scopeMemory = getAgentPermissionService({ projectRoot: process.cwd() });
    const profileAccessAdvisor = new SmartDecisionAdvisor({
      permissionService: scopeMemory,
      peerReviewService: new PeerReviewAdvisoryService(),
      enabled: true,
    });
    this.orchestrator = new ZavorthToolRuntimeOrchestrator({
      capturePipelineHistory: false,
      startBackgroundBridges: false,
      profileAccessGate: this.buildProfileAccessGate(profileAccessAdvisor),
    });
    // Register any extra tools (e.g. GatewayRoomGroupManageTool) in the orchestrator
    for (const tool of runtime.extraTools ?? []) {
      this.orchestrator.registerTool(tool);
    }
    this.executionBoundary = runtime.executionBoundary || new EchoExecutionBoundaryService();
    this.executionLedger = runtime.executionLedger || new ExecutionLedgerService({
      filePath: this.resolveDefaultRuntimeFile('echo-execution-ledger.json'),
    });
    this.voiceTelemetry = runtime.voiceTelemetry || new VoiceTelemetryService();
    this.speechSynthesisService = runtime.speechSynthesisService || new SpeechSynthesisService({
      voiceTelemetry: this.voiceTelemetry,
      speechSynthesisAdapter: runtime.voiceProvider,
      costEstimator: estimateTtsCostUsd,
    });
    this.capabilityRegistry = runtime.capabilityRegistry || getDefaultCapabilityRegistry();
    this.capabilityCatalog = new CapabilityCatalogService();
    this.capabilitySurfaceState = runtime.capabilitySurfaceState || new CapabilitySurfaceStateService();
    this.capabilityCatalog.registerTools(this.orchestrator.listAllTools() as unknown as ToolDefinition[], this.capabilityRegistry);
    this.watchModeControlPlane = runtime.watchModeControlPlane || new ZavorthWatchModeControlPlaneService();
    this.executionLoop = new EchoExecutionLoop({
      orchestrator: this.orchestrator,
      llmRuntime: this.llmRuntime,
      permissions: this.permissions,
      pendingExecutions: this.pendingExecutions,
      executionBoundary: this.executionBoundary,
      decorateToolCall: (toolCall) => this.buildToolCallRecord(toolCall),
      buildLlmRunOptions: () => this.buildLlmRunOptions(),
    });
    this.controlPlanes = runtime.controlPlaneApi || createDefaultInternalControlPlaneApi({
      planes: [{
        id: 'echo',
        label: 'Echo',
        buildSnapshot: async () => this.buildRawSnapshot(),
      }],
    });
  }

  public async processIntent(prompt: string, options: EchoSurfaceOptions = {}): Promise<EchoResult> {
    const startTime = Date.now();
    const normalizedPrompt = String(prompt || '').trim();
    const normalizedOptions = normalizeSurfaceOptions(options);
    const correlation = createBoundaryCorrelation({
      sessionId: normalizedOptions.sessionId || null,
    });
    const runContext = buildCanonicalRunContext({
      correlation,
      sessionId: normalizedOptions.sessionId || null,
      surface: normalizedOptions.surface,
      requestedBy: normalizedOptions.requestedBy,
      profile: normalizedOptions.category || null,
    });

    try {
      const loopResult = await this.executionLoop.run({
        prompt: normalizedPrompt,
        options: normalizedOptions,
        correlation,
        startTime,
      });

      const entry = this.buildExecutionEntry({
        prompt: normalizedPrompt,
        startTime,
        status: loopResult.status,
        toolCalls: loopResult.toolCalls,
        finalResponse: loopResult.response,
        llmRaw: loopResult.llmRaw,
        correlation,
        runContext,
        metadata: {
          requestedBy: normalizedOptions.requestedBy,
          surface: normalizedOptions.surface,
          category: normalizedOptions.category || null,
          toolsExecuted: loopResult.toolsExecuted.slice(),
          blockedTools: loopResult.blockedTools.slice(),
          permissionsRequested: loopResult.permissionsRequested.slice(),
        },
      });
      this.executionLedger.append(entry);

      return {
        response: loopResult.response,
        toolsExecuted: loopResult.toolsExecuted,
        permissionsRequested: loopResult.permissionsRequested,
        executionEntry: entry,
      };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const entry = this.buildExecutionEntry({
        prompt: normalizedPrompt,
        startTime,
        status: 'error',
        toolCalls: [],
        finalResponse: err.message,
        llmRaw: null,
        correlation,
        runContext,
        metadata: {
          requestedBy: normalizedOptions.requestedBy,
          surface: normalizedOptions.surface,
          category: normalizedOptions.category || null,
        },
      });
      this.executionLedger.append(entry);
      return {
        response: `Error in Echo pipeline: ${err.message}`,
        toolsExecuted: [],
        permissionsRequested: [],
        executionEntry: entry,
      };
    }
  }

  public listTools(category?: string): ToolDefinition[] {
    if (category) {
      return this.orchestrator.getSchemasForCategory(category as ToolCategory) as unknown as ToolDefinition[];
    }
    return this.orchestrator.listAllTools() as unknown as ToolDefinition[];
  }

  public getHistory(limit?: number): EchoExecutionEntry[] {
    return this.executionLedger.list(limit);
  }

  public getPendingPermissions(): PermissionRequest[] {
    return this.permissions.listPending();
  }

  public async resolvePermission(
    id: string,
    approved: boolean,
    resolvedByInput?: Partial<EchoPermissionResolverContext> | null,
  ): Promise<EchoPermissionResolutionResult> {
    const resolvedBy = normalizeResolverContext(resolvedByInput);
    const request = this.permissions.check(id);
    if (!request) {
      return { ok: false, id, error: `Permission "${id}" not found.` };
    }

    if (request.status !== 'pending') {
      return {
        ok: false,
        id,
        status: request.status === 'approved' ? 'approved' : 'denied',
        error: `Permission "${id}" already foi resolvida como ${request.status}.`,
      correlation: extractCorrelation(request.metadata || {}),
        resolvedBy,
      };
    }

    const context = this.pendingExecutions.get(id);
    const resolved = this.permissions.resolve(id, approved);
    if (!resolved) {
      return { ok: false, id, error: `Permission "${id}" cannot be resolved.` };
    }

    const correlation = createBoundaryCorrelation({
      ...(context?.correlation || extractCorrelation(request.metadata || {})),
      approvalId: id,
    });
    const runContext = buildCanonicalRunContext({
      correlation,
      sessionId: context?.sessionId || correlation.sessionId || null,
      surface: text(context?.metadata?.surface, 'echo'),
      requestedBy: text(context?.metadata?.requestedBy, 'echo'),
      profile: context?.category || null,
    });

    if (!approved) {
      this.pendingExecutions.delete(id);
      const response = `Permission "${id}" denied. Action "${request.action}" was not executed.`;
      const entry = this.buildExecutionEntry({
        prompt: context?.prompt || request.reason,
        startTime: Date.now(),
        status: 'permission_denied',
        toolCalls: [{
          toolName: context?.toolName || request.action,
          args: context?.args || {},
          securityDecision: 'permission_denied',
          result: response,
          durationMs: 0,
          correlation,
        }],
        finalResponse: response,
        llmRaw: null,
        correlation,
        runContext,
        metadata: {
          permissionId: id,
          pendingKind: context?.kind || 'tool',
          resolvedBy,
        },
      });
      this.executionLedger.append(entry);
      return {
        ok: true,
        id,
        status: 'denied',
        response,
        toolsExecuted: [],
        executionEntry: entry,
        correlation,
        resolvedBy,
      };
    }

    if (!context) {
      return {
        ok: true,
        id,
        status: 'approved',
        response: `Permission "${id}" approved, but there is no linked Echo execution.`,
        toolsExecuted: [],
        correlation,
        resolvedBy,
      };
    }

    this.pendingExecutions.delete(id);
    const approvedIntent = {
      ...(context.intent || this.executionBoundary.buildToolIntent({
        prompt: context.prompt,
        toolName: context.toolName || request.action,
        args: context.args,
        category: context.category,
        sessionId: context.sessionId || null,
        approved: true,
      requestedBy: text(context.metadata?.requestedBy, 'echo'),
      surface: text(context.metadata?.surface, 'echo'),
        correlation,
      })),
      approved: true,
      correlation,
    };
    const outcome = await this.executionBoundary.execute(approvedIntent);
    let response = outcome.summary;
    const toolsExecuted: string[] = [];
    const toolCalls: EchoToolCall[] = [];

    if (context.toolName) {
      const toolStart = Date.now();
      const executionResult = await this.orchestrator.executePipeline(
        context.prompt,
        context.toolName,
        context.args,
        {
          sessionId: context.sessionId || undefined,
          traceId: outcome.correlation.traceId,
          runId: outcome.correlation.runId,
          approvalId: id,
          artifactId: outcome.correlation.artifactId,
        },
      );
      response = executionResult.response;
      toolsExecuted.push(context.toolName);
      toolCalls.push({
        ...this.buildToolCallRecord({
          toolName: context.toolName,
          args: context.args,
          securityDecision: 'approved',
          result: executionResult.response,
          durationMs: Date.now() - toolStart,
          data: executionResult.data,
          correlation: outcome.correlation,
        }),
      });
    }

    const entry = this.buildExecutionEntry({
      prompt: context.prompt,
      startTime: Date.now(),
      status: outcome.ok ? 'success' : 'error',
      toolCalls,
      finalResponse: response,
      llmRaw: null,
      correlation: outcome.correlation,
      runContext: outcome.runContext,
      metadata: {
        permissionId: id,
        pendingKind: context.kind,
        toolsExecuted: toolsExecuted.slice(),
        resolvedBy,
      },
    });
    this.executionLedger.append(entry);

    return {
      ok: true,
      id,
      status: 'approved',
      response,
      toolsExecuted,
      executionEntry: entry,
      correlation: outcome.correlation,
      resolvedBy,
    };
  }

  public approvePermission(id: string): Promise<EchoPermissionResolutionResult> {
    return this.resolvePermission(id, true);
  }

  public denyPermission(id: string): Promise<EchoPermissionResolutionResult> {
    return this.resolvePermission(id, false);
  }

  public async testConnection(): Promise<{ online: boolean; model: string; latencyMs: number; providerName: string }> {
    const start = Date.now();
    const providerName = this.llmRuntime.getPreferredProviderName();

    if (providerName !== 'ollama') {
      return {
        online: this.llmRuntime.isProviderAvailable(providerName),
        model: process.env.ZAVORTH_LLM_MODEL || providerName,
        providerName,
        latencyMs: Date.now() - start,
      };
    }

    const baseUrl = process.env.OLLAMA_BASE_URL || 'http://localhost:11434/v1';
    const model = process.env.OLLAMA_MODEL || getModelForProvider('ollama');

    try {
      const res = await safeFetch(`${baseUrl}/models`, {
        signal: AbortSignal.timeout(3000),
      }, {
        serviceName: 'Zavorth Echo Ollama connection test',
        allowLoopback: true,
      });
      return {
        online: res.ok,
        model,
        providerName,
        latencyMs: Date.now() - start,
      };
    } catch (error: unknown) {logger.warn('[Zavorth] network request failed', error);
    return {
        online: false,
        model,
        providerName,
        latencyMs: Date.now() - start,
      };
  }
  }

  public async buildSnapshot(): Promise<EchoSnapshot> {
    const snapshot = await this.controlPlanes.readSnapshot<EchoSnapshot>({
      planeId: 'echo',
      surface: 'echo',
      requestedBy: 'echo',
      profile: null,
      correlation: null,
    });
    return snapshot.data || await this.buildRawSnapshot();
  }

  public buildVoiceMetricsSnapshot(): EchoVoiceMetricsSnapshot {
    return this.voiceTelemetry.buildSnapshot();
  }

  public async synthesizeSpeech(input: {
    text: string;
    surface?: string;
    requestedBy?: string;
    sessionId?: string;
    model?: string;
    voiceName?: string;
    languageCode?: string;
  }): Promise<
    | {
      ok: true;
      audio: Buffer;
      mimeType: string;
      model: string | null;
      voiceName: string | null;
      languageCode: string | null;
      latencyMs: number;
    }
    | {
      ok: false;
      statusCode: number;
      error: string;
    }
  > {
    const result = await this.speechSynthesisService.synthesize(input);
    if (result.ok === false) {
      return asSpeechFailure(result);
    }
    return asSpeechSuccess(result);
  }

  private async buildRawSnapshot(): Promise<EchoSnapshot> {
    const allTools = this.orchestrator.listAllTools();
    const history = this.executionLedger.list(20);
    const categoryCounts: Record<string, number> = {};

    for (const tool of allTools) {
      const category = String(tool.category || tool.name.split('_')[0]).toLowerCase();
      categoryCounts[category] = (categoryCounts[category] || 0) + 1;
    }

    const connection = await this.testConnection();
    const watchMode = this.watchModeControlPlane
      ? this.buildWatchModeSurfaceSnapshot(this.watchModeControlPlane.buildSnapshot({ limit: 4 }))
      : null;
    const recentPhysicalEvents = this.collectRecentPhysicalEvents();
    const voiceMetrics = this.buildVoiceMetricsSnapshot();

    return {
      generatedAt: new Date().toISOString(),
      summary: {
        totalTools: allTools.length,
        categoryCounts,
        recentExecutions: history.length,
        llmOnline: connection.online,
        preferredProvider: connection.providerName,
        ollamaOnline: connection.providerName === 'ollama' ? connection.online : false,
      },
      tools: allTools,
      recentHistory: history,
      watchMode,
      voiceMetrics,
      capabilityLifecycle: this.capabilitySurfaceState.buildCapabilityLifecycle(this.orchestrator.listRegisteredTools()),
      signals: {
        recentPhysicalEvents,
      },
    };
  }

  private buildWatchModeSurfaceSnapshot(
    snapshot: ZavorthWatchModeControlPlaneSnapshot,
  ): EchoWatchModeSurfaceSnapshot {
    return {
      generatedAt: snapshot.generatedAt,
      posture: snapshot.summary.posture,
      activeStatus: snapshot.summary.activeStatus,
      pendingApprovals: snapshot.summary.pendingApprovals,
      artifactEntries: snapshot.summary.artifactEntries,
      throttledScreenshots: snapshot.summary.throttledScreenshots,
      droppedTimelineEntries: snapshot.summary.droppedTimelineEntries,
      averageApprovalLatencyMs: snapshot.summary.averageApprovalLatencyMs,
      strictApprovalDefault: snapshot.summary.strictApprovalDefault,
      allowedApps: snapshot.summary.allowedApps,
      allowedSites: snapshot.summary.allowedSites,
      cost: {
        level: snapshot.cost.level,
        score: snapshot.cost.score,
        summary: snapshot.cost.summary,
      },
      headline: snapshot.narrative.headline,
      operatorSummary: snapshot.narrative.operatorSummary,
      nextAction: snapshot.narrative.nextAction,
      cards: snapshot.cards.map((entry) => ({
        id: entry.id,
        label: entry.label,
        posture: entry.posture,
        summary: entry.summary,
        command: entry.command,
      })),
      actions: snapshot.actions.map((entry) => ({
        id: entry.id,
        label: entry.label,
        severity: entry.severity,
        reason: entry.reason,
        command: entry.command,
      })),
    };
  }

  private buildExecutionEntry(input: {
    prompt: string;
    startTime: number;
    status: EchoExecutionEntry['status'];
    toolCalls: EchoToolCall[];
    finalResponse: string;
    llmRaw: string | null;
    correlation: ZavorthBoundaryCorrelation;
    runContext: ReturnType<typeof buildCanonicalRunContext>;
    metadata?: Record<string, unknown>;
  }): EchoExecutionEntry {
    return {
      id: `exec_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      prompt: input.prompt,
      llmRaw: input.llmRaw,
      toolCalls: input.toolCalls,
      finalResponse: input.finalResponse,
      status: input.status,
      durationMs: Date.now() - input.startTime,
      correlation: input.correlation,
      runContext: input.runContext,
      metadata: input.metadata || {},
    };
  }

  private buildToolCallRecord(input: EchoToolCall): EchoToolCall {
    const projected = this.capabilitySurfaceState.projectExecutionData(input.data);
    return {
      ...input,
      lifecycle: projected.lifecycle,
      artifact: projected.artifact,
      policy: projected.policy,
    };
  }

  private buildLlmRunOptions() {
    return {
      providerName: this.llmRuntime.getPreferredProviderName(),
      allowFallback: true,
      fallbackOrder: [...this.llmFallbackOrder],
    };
  }

  private normalizeLlmFallbackOrder(input: readonly string[] | undefined): string[] {
    const seen = new Set<string>();
    const normalized = (input || [])
      .map((provider) => String(provider || '').trim().toLowerCase())
      .filter((provider) => {
        if (!provider || seen.has(provider)) {
          return false;
        }
        seen.add(provider);
        return true;
      });
    return normalized.length > 0 ? normalized : [...DEFAULT_ECHO_LLM_FALLBACK_ORDER];
  }

  private resolveDefaultRuntimeFile(name: string): string | null {
    return resolveEchoRuntimeFile(name);
  }

  private collectRecentPhysicalEvents(): EchoPhysicalSignalRecord[] {
    const tools = this.orchestrator.listRegisteredTools() as Array<{
      getRecentPhysicalEvents?: (limit?: number) => unknown[];
    }>;
    const events = tools.flatMap((tool) => {
      try {
        return typeof tool.getRecentPhysicalEvents === 'function'
          ? tool.getRecentPhysicalEvents(6)
          : [];
      } catch (error: unknown) {logger.warn('[Zavorth] process signal failed', error); return []; }
    });

    return events
      .map((entry) => this.normalizePhysicalEvent(entry))
      .filter((entry): entry is EchoPhysicalSignalRecord => Boolean(entry))
      .sort((left, right) => String(right.timestamp).localeCompare(String(left.timestamp)))
      .slice(0, 6);
  }

  private normalizePhysicalEvent(value: unknown): EchoPhysicalSignalRecord | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null;
    }
    const record = value as Record<string, unknown>;
    const id = optionalText(record.id);
    const timestamp = optionalText(record.timestamp);
    const entityId = optionalText(record.entityId);
    const newState = optionalText(record.newState);
    const feedback = optionalText(record.feedback);
    const severity = optionalText(record.severity);
    if (!id || !timestamp || !entityId || !newState || !feedback) {
      return null;
    }
    return {
      id,
      source: text(record.source, 'iot'),
      timestamp,
      entityId,
      oldState: optionalText(record.oldState),
      newState,
      feedback,
      severity: severity === 'critical' || severity === 'warn' ? severity : 'info',
    };
  }

  private buildProfileAccessGate(advisor: Pick<SmartDecisionAdvisor, 'advise'>): ProfileAccessGate {
    return {
      requestProfileAccess: async (input) => {
        if (input.approvalId && this.permissions.check(input.approvalId)?.status === 'approved') {
          return { allowed: true };
        }
        try {
          const advice = await advisor.advise({
            toolName: 'playwright_browser',
            pattern: `real-profile-access:${input.allowedDomains.length > 0 ? input.allowedDomains.join(',') : 'no-domains'}`,
            risk: 'danger',
            sessionId: input.sessionId || null,
            requiresApproval: true,
          });
          if (advice.action === 'allow') {
            return { allowed: true };
          }
          if (advice.action === 'deny') {
            const reason = advice.dissentingOpinions && advice.dissentingOpinions.length > 0
              ? advice.dissentingOpinions.join('; ')
              : 'Denied by decision policy or peer review veto.';
            return { allowed: false, reason };
          }
          return await this.requestProfileApproval(input);
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          logger.warn(`[ProfileAccessGate] evaluation failed; refusing to mount the real browser profile: ${message}`);
          return {
            allowed: false,
            reason: 'Profile access gate evaluation failed; refusing to mount the real browser profile.',
          };
        }
      },
    };
  }

  private async requestProfileApproval(input: ProfileAccessGateInput): Promise<ProfileAccessGateResult> {
    const request = await this.permissions.request({
      action: 'playwright_browser',
      resource: JSON.stringify({ useRealProfile: true, allowedDomains: input.allowedDomains }),
      reason: PROFILE_ACCESS_APPROVAL_REASON,
      metadata: {
        kind: 'tool',
        prompt: PROFILE_ACCESS_APPROVAL_PROMPT,
        toolName: 'playwright_browser',
        args: { useRealProfile: true, allowedDomains: input.allowedDomains },
        sessionId: input.sessionId || null,
        correlation: {
          approvalId: input.approvalId || null,
          sessionId: input.sessionId || null,
        },
      },
    });
    this.pendingExecutions.put({
      permissionId: request.id,
      kind: 'tool',
      prompt: PROFILE_ACCESS_APPROVAL_PROMPT,
      toolName: 'playwright_browser',
      args: { useRealProfile: true, allowedDomains: input.allowedDomains },
      sessionId: input.sessionId || null,
      requestedAt: request.requestedAt,
      correlation: {
        approvalId: request.id,
        sessionId: input.sessionId || null,
      },
      intent: null,
      metadata: {
        requestedBy: 'echo',
        surface: 'echo',
      },
    });
    return {
      allowed: false,
      approvalRequired: true,
      approvalId: request.id,
      reason: PROFILE_ACCESS_APPROVAL_REASON,
    };
  }

}

export { ZavorthEchoService as ZavorthToolRuntimeService };

const PROFILE_ACCESS_APPROVAL_REASON = 'Real browser profile access requires explicit operator approval.';
const PROFILE_ACCESS_APPROVAL_PROMPT = 'Mount the real browser profile for autonomous navigation.';
