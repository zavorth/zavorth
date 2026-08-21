import { config } from '../config/index.js';
import { ExecutionBoundaryService, EchoExecutionBoundaryService } from '../domain/execution/infrastructure/ExecutionBoundaryService.js';
import { CapabilityCatalogService } from '../domain/platform-ecosystem/infrastructure/CapabilityCatalogService.js';
import {
  ZavorthWatchModeControlPlaneService,
  type ZavorthWatchModeControlPlaneSnapshot,
} from './ZavorthWatchModeControlPlaneService.js';
import { GeminiVoiceService } from '../providers/GeminiVoiceService.js';
import { logger } from '../logger.js';

import { buildCanonicalRunContext } from '../contracts/ExecutionLifecycleContract.js';
import path from 'path';
import {
  createBoundaryCorrelation,
  type ZavorthBoundaryCorrelation,
} from '../contracts/InternalBoundaryContract.js';

import { DEFAULT_TOOL_RUNTIME_LLM_FALLBACK_ORDER } from '../config/sections/providerConfig.js';
import { getDefaultCapabilityRegistry, type CapabilityRegistry } from '../capabilities/CapabilityRegistry.js';
import { InternalControlPlaneApiService } from '../api/internal/InternalControlPlaneApiService.js';
import { ZavorthEchoOrchestrator, ZavorthToolRuntimeOrchestrator } from '../tool-runtime/orchestrator/ZavorthEchoOrchestrator.js';
import { LlmRuntimeService } from './llm/LlmRuntimeService.js';
import {
  ZavorthProactivePermissionService,
  type PermissionRequest,
} from './ZavorthProactivePermissionService.js';

import { EchoExecutionLedgerService, ExecutionLedgerService } from '../domain/execution/infrastructure/ExecutionLedgerService.js';
import { EchoPendingExecutionStoreService, PendingExecutionStoreService } from '../domain/execution/infrastructure/PendingExecutionStoreService.js';
import {
  estimateGeminiTtsCostUsd,
  EchoVoiceTelemetryService,
  VoiceTelemetryService,
  type EchoVoiceMetricsSnapshot,
  type VoiceMetricsSnapshot,
} from '../domain/observability/infrastructure/VoiceTelemetryService.js';

import { EchoCapabilitySurfaceStateService, CapabilitySurfaceStateService } from '../domain/platform-ecosystem/application/CapabilitySurfaceStateService.js';
import {
  EchoSpeechSynthesisService,
  SpeechSynthesisService,
} from '../domain/surface/application/SpeechSynthesisService.js';

import { EchoExecutionLoop, ExecutionLoop } from './ExecutionLoop.js';
import { safeFetch } from '../security/SafeFetchService.js';

import type { ToolDefinition } from '../providers/ILlmProvider.js';
import type { ToolCategory } from '../tool-runtime/types/IZavorthTool.js';
import type {
  EchoExecutionEntry,
  EchoPhysicalSignalRecord,
  EchoPermissionResolutionResult,
  EchoPermissionResolverContext,
  EchoResult,
  EchoSnapshot,
  EchoToolCall,
  EchoWatchModeSurfaceSnapshot,
  ToolRuntimeExecutionEntry,
  ToolRuntimePhysicalSignalRecord,
  ToolRuntimePermissionResolutionResult,
  ToolRuntimePermissionResolverContext,
  ToolRuntimeResult,
  ToolRuntimeSnapshot,
  ToolRuntimeToolCall,
  ToolRuntimeWatchModeSurfaceSnapshot,
} from '../tool-runtime/types/EchoTypes.js';
import type {
  ZavorthEchoRuntime,
  EchoSurfaceOptions,
  ZavorthToolRuntimeRuntime,
  ToolRuntimeSurfaceOptions,
} from './ZavorthEchoServiceTypes.js';

import {
  asSpeechFailure,
  asSpeechSuccess,
  extractCorrelation,
  normalizeResolverContext,
  normalizeSurfaceOptions,
  optionalText,
  text,
} from './ZavorthEchoServiceSupport.js';
import { asErrorLike } from '../utils/errorLike.js';

/**
 * High-level ToolRuntime pipeline service used by the zavorthControl and the voice agent.
 * The public API remains stable while execution, permissions and snapshots
 * are re-anchored in the canonical internal boundaries.
 */
export class ZavorthToolRuntimeService {
  private readonly orchestrator: ZavorthToolRuntimeOrchestrator;
  private readonly llmRuntime: LlmRuntimeService;
  private readonly permissions: ZavorthProactivePermissionService;
  private readonly pendingExecutions: PendingExecutionStoreService;
  private readonly executionBoundary: ExecutionBoundaryService;
  private readonly executionLedger: ExecutionLedgerService;
  private readonly voiceTelemetry: VoiceTelemetryService;
  private readonly speechSynthesisService: Pick<SpeechSynthesisService, 'synthesize'>;
  private readonly capabilityRegistry: CapabilityRegistry;
  private readonly capabilityCatalog: CapabilityCatalogService;
  private readonly capabilitySurfaceState: CapabilitySurfaceStateService;
  private readonly controlPlanes: InternalControlPlaneApiService;
  private readonly watchModeControlPlane: Pick<ZavorthWatchModeControlPlaneService, 'buildSnapshot'> | null;
  private readonly llmFallbackOrder: string[];
  private readonly executionLoop: ExecutionLoop;

  constructor(runtime: ZavorthToolRuntimeRuntime = {}) {
    this.orchestrator = new ZavorthToolRuntimeOrchestrator({
      capturePipelineHistory: false,
      startBackgroundBridges: false,
    });
    this.llmRuntime = new LlmRuntimeService(runtime.llmProvider);
    this.llmFallbackOrder = this.normalizeLlmFallbackOrder(runtime.llmFallbackOrder || (config as any).toolRuntimeLlmFallbackOrder || (config as any).echoLlmFallbackOrder);
    this.permissions = runtime.permissionService || new ZavorthProactivePermissionService({
      filePath: this.resolveDefaultRuntimeFile('tool-runtime-permissions.json'),
    });
    this.pendingExecutions = runtime.pendingExecutionStore || new PendingExecutionStoreService({
      filePath: this.resolveDefaultRuntimeFile('tool-runtime-pending-executions.json'),
    });
    this.executionBoundary = runtime.executionBoundary || new ExecutionBoundaryService();
    this.executionLedger = runtime.executionLedger || new ExecutionLedgerService({
      filePath: this.resolveDefaultRuntimeFile('tool-runtime-execution-ledger.json'),
    });
    this.voiceTelemetry = runtime.voiceTelemetry || new VoiceTelemetryService();
    this.speechSynthesisService = runtime.speechSynthesisService || new SpeechSynthesisService({
      voiceTelemetry: this.voiceTelemetry,
      geminiVoiceService: runtime.geminiVoiceService || new GeminiVoiceService(),
      costEstimator: estimateGeminiTtsCostUsd,
    });
    this.capabilityRegistry = runtime.capabilityRegistry || getDefaultCapabilityRegistry();
    this.capabilityCatalog = new CapabilityCatalogService();
    this.capabilitySurfaceState = runtime.capabilitySurfaceState || new CapabilitySurfaceStateService();
    this.capabilityCatalog.registerTools(this.orchestrator.listAllTools(), this.capabilityRegistry);
    this.watchModeControlPlane = runtime.watchModeControlPlane || new ZavorthWatchModeControlPlaneService();
    this.executionLoop = new ExecutionLoop({
      orchestrator: this.orchestrator,
      llmRuntime: this.llmRuntime,
      permissions: this.permissions,
      pendingExecutions: this.pendingExecutions,
      executionBoundary: this.executionBoundary,
      decorateToolCall: (toolCall: any) => this.buildToolCallRecord(toolCall),
      buildLlmRunOptions: () => this.buildLlmRunOptions(),
    });
    this.controlPlanes = runtime.controlPlaneApi || new InternalControlPlaneApiService({
      planes: [{
        id: 'tool-runtime',
        label: 'Echo',
        buildSnapshot: async () => this.buildRawSnapshot(),
      }],
    });
  }

  public async processIntent(prompt: string, options: ToolRuntimeSurfaceOptions = {}): Promise<ToolRuntimeResult> {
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
        response: `Error in ToolRuntime pipeline: ${err.message}`,
        toolsExecuted: [],
        permissionsRequested: [],
        executionEntry: entry,
      };
    }
  }

  public listTools(category?: string): ToolDefinition[] {
    if (category) {
      return this.orchestrator.getSchemasForCategory(category as ToolCategory);
    }
    return this.orchestrator.listAllTools();
  }

  public getHistory(limit?: number): ToolRuntimeExecutionEntry[] {
    return this.executionLedger.list(limit);
  }

  public getPendingPermissions(): PermissionRequest[] {
    return this.permissions.listPending();
  }

  public async resolvePermission(
    id: string,
    approved: boolean,
    resolvedByInput?: Partial<ToolRuntimePermissionResolverContext> | null,
  ): Promise<ToolRuntimePermissionResolutionResult> {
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
      surface: text(context?.metadata?.surface, 'tool-runtime'),
      requestedBy: text(context?.metadata?.requestedBy, 'tool-runtime'),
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
        response: `Permission "${id}" approved, but there is no linked ToolRuntime execution.`,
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
      requestedBy: text(context.metadata?.requestedBy, 'tool-runtime'),
      surface: text(context.metadata?.surface, 'tool-runtime'),
        correlation,
      })),
      approved: true,
      correlation,
    };
    const outcome = await this.executionBoundary.execute(approvedIntent);
    let response = outcome.summary;
    const toolsExecuted: string[] = [];
    const toolCalls: ToolRuntimeToolCall[] = [];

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

  public approvePermission(id: string): Promise<ToolRuntimePermissionResolutionResult> {
    return this.resolvePermission(id, true);
  }

  public denyPermission(id: string): Promise<ToolRuntimePermissionResolutionResult> {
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
    const model = process.env.OLLAMA_MODEL || 'gemma2:2b';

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

  public async buildSnapshot(): Promise<ToolRuntimeSnapshot> {
    const snapshot = await this.controlPlanes.readSnapshot<ToolRuntimeSnapshot>({
      planeId: 'tool-runtime',
      surface: 'tool-runtime',
      requestedBy: 'tool-runtime',
      profile: null,
      correlation: null,
    });
    return snapshot.data || await this.buildRawSnapshot();
  }

  public buildVoiceMetricsSnapshot(): VoiceMetricsSnapshot {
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
    if (!result.ok) {
      return asSpeechFailure(result);
    }
    return asSpeechSuccess(result);
  }

  private async buildRawSnapshot(): Promise<ToolRuntimeSnapshot> {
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
  ): ToolRuntimeWatchModeSurfaceSnapshot {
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
    status: ToolRuntimeExecutionEntry['status'];
    toolCalls: ToolRuntimeToolCall[];
    finalResponse: string;
    llmRaw: string | null;
    correlation: ZavorthBoundaryCorrelation;
    runContext: ReturnType<typeof buildCanonicalRunContext>;
    metadata?: Record<string, unknown>;
  }): ToolRuntimeExecutionEntry {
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

  private buildToolCallRecord(input: ToolRuntimeToolCall): ToolRuntimeToolCall {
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
    return normalized.length > 0 ? normalized : [...DEFAULT_TOOL_RUNTIME_LLM_FALLBACK_ORDER];
  }

  private resolveDefaultRuntimeFile(name: string): string | null {
    if ((process.env.NODE_ENV || '').toLowerCase() === 'test') {
      return null;
    }
    return path.join(config.dataDir, 'runtime', name);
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
}

export const ZavorthEchoService = ZavorthToolRuntimeService;
export type ZavorthEchoService = ZavorthToolRuntimeService;
