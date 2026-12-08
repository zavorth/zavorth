import { wrapToolOutputForLlm } from '../../security/ToolOutputTrust.js';

import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import type {
  ZavorthBoundaryCorrelation,
} from '../../../contracts/core/InternalBoundaryContract.js';
import type { ZavorthToolRuntimeOrchestrator } from '../../ecosystem/tool-runtime/orchestrator/ZavorthToolRuntimeOrchestrator.js';
import type { ToolCategory } from '../../ecosystem/tool-runtime/types/IZavorthTool.js';
import type {
  EchoExecutionEntry,
  EchoToolCall,
} from '../../ecosystem/tool-runtime/types/ToolRuntimeTypes.js';
import type {
  ChatMessage,
  ToolDefinition,
} from '../../providers/domain/ports/ILanguageModelProvider.js';
import type { EchoExecutionBoundaryService } from '../infrastructure/ExecutionBoundaryService.js';
import type { PendingExecutionStoreService } from '../infrastructure/PendingExecutionStoreService.js';
import type { LlmRunOptions, LlmRuntimeService } from '../../providers/infrastructure/llm/LlmRuntimeService.js';
import type {
  NormalizedEchoSurfaceOptions,
  ToolExecutionTrace,
} from './ZavorthToolRuntimeServiceTypes.js';
import type { ZavorthProactivePermissionService } from './ZavorthProactivePermissionService.js';
import { normalizeToolArgs } from './ZavorthToolRuntimeServiceSupport.js';
import {
  buildUntrustedContentFirewallInstruction,
  containsUntrustedContentMarker,
  withUntrustedInputMetadata,
} from '../../security/UntrustedContent.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { getSharedProactivePushService } from '../../channels/application/ProactivePushNotificationService.js';
import { getSharedExternalHarnessRouter } from './ExternalHarnessTurnRouter.js';
import { CORE_SUBSYSTEM_PLUGIN_IDS } from '../../ecosystem/plugins/CoreSubsystemKernelPlugins.js';
import { resolveKernelManagedService } from '../../ecosystem/plugins/KernelServiceResolver.js';

export type EchoExecutionLoopResult = {
  response: string;
  status: EchoExecutionEntry['status'];
  toolCalls: EchoToolCall[];
  llmRaw: string | null;
  toolsExecuted: string[];
  permissionsRequested: string[];
  blockedTools: string[];
};

type EchoExecutionLoopRuntime = {
  orchestrator: Pick<
    ZavorthToolRuntimeOrchestrator,
    'getSchemasForCategory' | 'listAllTools' | 'getToolByName' | 'executePipeline'
  >;
  llmRuntime: Pick<LlmRuntimeService, 'chat'>;
  permissions: Pick<ZavorthProactivePermissionService, 'request'>;
  pendingExecutions: Pick<PendingExecutionStoreService, 'put'>;
  executionBoundary: Pick<EchoExecutionBoundaryService, 'buildToolIntent' | 'decide' | 'execute'>;
  decorateToolCall: (toolCall: EchoToolCall) => EchoToolCall;
  buildLlmRunOptions: () => LlmRunOptions;
};

export type EchoExecutionLoopInput = {
  prompt: string;
  options: NormalizedEchoSurfaceOptions;
  correlation: ZavorthBoundaryCorrelation;
  startTime: number;
};

export class EchoExecutionLoop {
  private readonly orchestrator: EchoExecutionLoopRuntime['orchestrator'];
  private readonly llmRuntime: EchoExecutionLoopRuntime['llmRuntime'];
  private readonly permissions: EchoExecutionLoopRuntime['permissions'];
  private readonly pendingExecutions: EchoExecutionLoopRuntime['pendingExecutions'];
  private readonly executionBoundary: EchoExecutionLoopRuntime['executionBoundary'];
  private readonly decorateToolCall: EchoExecutionLoopRuntime['decorateToolCall'];
  private readonly buildLlmRunOptions: EchoExecutionLoopRuntime['buildLlmRunOptions'];

  constructor(runtime: EchoExecutionLoopRuntime) {
    this.orchestrator = runtime.orchestrator;
    this.llmRuntime = runtime.llmRuntime;
    this.permissions = runtime.permissions;
    this.pendingExecutions = runtime.pendingExecutions;
    this.executionBoundary = runtime.executionBoundary;
    this.decorateToolCall = runtime.decorateToolCall;
    this.buildLlmRunOptions = runtime.buildLlmRunOptions;
  }

  private getActiveLlmRuntime(): EchoExecutionLoopRuntime['llmRuntime'] {
    return resolveKernelManagedService({
      pluginId: CORE_SUBSYSTEM_PLUGIN_IDS.providers,
      serviceKey: 'llm.runtime',
      fallback: this.llmRuntime,
    });
  }

  public async run(input: EchoExecutionLoopInput): Promise<EchoExecutionLoopResult> {
    const externalRoute = await getSharedExternalHarnessRouter().tryRoute({
      prompt: input.prompt,
      harnessId: (input.options as { harnessId?: string }).harnessId,
      sessionId: input.options.sessionId || null,
    });
    if (externalRoute) {
      const responseText = externalRoute.ok
        ? externalRoute.output
        : externalRoute.error || `External harness "${externalRoute.harnessId}" failed.`;
      void getSharedProactivePushService().notifyTurnCompleted({
        sessionId: input.options.sessionId || 'default',
        title: `Harness ${externalRoute.harnessId} completed`,
        summary: responseText.slice(0, 180),
        durationMs: Date.now() - input.startTime,
      });
      return {
        response: responseText,
        status: externalRoute.ok ? 'success' : 'error',
        toolCalls: [],
        llmRaw: responseText,
        toolsExecuted: [`external_harness:${externalRoute.harnessId}`],
        permissionsRequested: [],
        blockedTools: [],
      };
    }

    const tools = this.listTools(input.options.category);
    const messages = this.buildInitialMessages(input.prompt, (input.options as { lang?: string }).lang);
    const activeLlmRuntime = this.getActiveLlmRuntime();
    const llmResponse = await activeLlmRuntime.chat(messages, tools, {
      ...this.buildLlmRunOptions(),
      telemetry: this.buildTelemetry(input),
    });

    if (!llmResponse.toolCalls || llmResponse.toolCalls.length === 0) {
      return {
        response: llmResponse.content || 'The model responded but did not use any tool.',
        status: 'success',
        toolCalls: [],
        llmRaw: llmResponse.content,
        toolsExecuted: [],
        permissionsRequested: [],
        blockedTools: [],
      };
    }

    const traces: ToolExecutionTrace[] = [];
    const resultLines: string[] = [];
    const toolsExecuted: string[] = [];
    const permissionsRequested: string[] = [];
    const blockedTools: string[] = [];

    for (const toolCall of llmResponse.toolCalls) {
      const tool = this.orchestrator.getToolByName(toolCall.name);
      const normalizedToolArgs = normalizeToolArgs(toolCall.arguments);
      const toolArgs = containsUntrustedContentMarker(messages)
        || containsUntrustedContentMarker(toolCall.arguments)
        ? withUntrustedInputMetadata(normalizedToolArgs, 'echo-contained-untrusted-evidence')
        : normalizedToolArgs;
      const intent = this.executionBoundary.buildToolIntent({
        prompt: input.prompt,
        toolName: toolCall.name,
        args: toolArgs,
        category: input.options.category || tool?.category,
        dangerLevel: tool?.dangerLevel || null,
        requiresPermission: tool?.requiresPermission === true,
        sessionId: input.options.sessionId || null,
        approved: false,
        requestedBy: input.options.requestedBy,
        surface: input.options.surface,
        correlation: input.correlation,
      });
      const decision = await this.executionBoundary.decide(intent);

      if (decision.decision === 'blocked') {
        const blockedMessage = decision.summary || `Tool "${toolCall.name}" was blocked by the active policy.`;
        blockedTools.push(toolCall.name);
        traces.push({
          toolCall: {
            toolName: toolCall.name,
            args: toolArgs,
            securityDecision: 'blocked',
            result: blockedMessage,
            durationMs: Date.now() - input.startTime,
            correlation: decision.correlation,
          },
        });
        resultLines.push(blockedMessage);
        continue;
      }

      if (tool?.requiresPermission || decision.decision === 'approval_required' || decision.approval.required) {
        const permission = await this.permissions.request({
          action: toolCall.name,
          resource: JSON.stringify(toolArgs),
          reason: decision.summary || `The LLM wants to run ${toolCall.name} in response to: "${input.prompt}"`,
          metadata: {
            kind: 'tool',
            prompt: input.prompt,
            toolName: toolCall.name,
            args: toolArgs,
            category: input.options.category || tool?.category || null,
            sessionId: input.options.sessionId || null,
            correlation: {
              ...decision.correlation,
              approvalId: decision.approval.approvalId || null,
            },
            runContext: decision.runContext,
            intent,
            intelligenceRiskGate: decision.metadata.intelligenceRiskGate || null,
          },
        });
        const pendingIntent = {
          ...intent,
          correlation: {
            ...decision.correlation,
            approvalId: permission.id,
            sessionId: input.options.sessionId || decision.correlation.sessionId || null,
          },
        };
        this.pendingExecutions.put({
          permissionId: permission.id,
          kind: 'tool',
          prompt: input.prompt,
          toolName: toolCall.name,
          args: toolArgs,
          category: input.options.category || tool?.category,
          sessionId: input.options.sessionId || null,
          requestedAt: permission.requestedAt,
          correlation: pendingIntent.correlation || null,
          intent: pendingIntent,
          metadata: {
            requestedBy: input.options.requestedBy,
            surface: input.options.surface,
          },
        });
        permissionsRequested.push(permission.id);

        const pendingMessage =
          `Action "${toolCall.name}" requires permission. `
          + `ID: ${permission.id}. Approve in the panel to run.`;
        void getSharedProactivePushService().notifyApprovalRequired({
          sessionId: input.options.sessionId || 'default',
          approvalId: permission.id,
          title: `Approval required: ${toolCall.name}`,
          summary: pendingMessage,
        });
        traces.push({
          toolCall: {
            toolName: toolCall.name,
            args: toolArgs,
            securityDecision: 'permission_required',
            result: pendingMessage,
            durationMs: Date.now() - input.startTime,
            correlation: pendingIntent.correlation || null,
          },
        });
        resultLines.push(pendingMessage);
        continue;
      }

      const outcome = await this.executionBoundary.execute({
        ...intent,
        approved: true,
        correlation: decision.correlation,
      });
      const toolStart = Date.now();
      const executionResult = await this.orchestrator.executePipeline(
        input.prompt,
        toolCall.name,
        toolArgs,
        {
          sessionId: input.options.sessionId,
          traceId: outcome.correlation.traceId,
          runId: outcome.correlation.runId,
          approvalId: outcome.correlation.approvalId,
          artifactId: outcome.correlation.artifactId,
        },
      );
      toolsExecuted.push(toolCall.name);
      resultLines.push(executionResult.response);
      traces.push({
        toolCall: this.decorateToolCall({
          toolName: toolCall.name,
          args: toolArgs,
          securityDecision: 'approved',
          result: executionResult.response,
          durationMs: Date.now() - toolStart,
          data: executionResult.data,
          correlation: outcome.correlation,
        }),
        inlineData: this.buildInlineData(executionResult.data),
      });
    }

    let finalResponse = resultLines.join('\n');
    if (toolsExecuted.length > 0 && permissionsRequested.length === 0) {
      messages.push({
        role: 'assistant',
        content: llmResponse.content,
        toolCalls: llmResponse.toolCalls,
      });
      messages.push(...traces.map((trace, index) => {
        const toolResultMessage: ChatMessage = {
          role: 'tool',
          toolCallId: llmResponse.toolCalls[index]?.id,
          toolName: trace.toolCall.toolName,
          content: wrapToolOutputForLlm(trace.toolCall.toolName, trace.toolCall.result, {
            source: 'echo_tool_result',
            tool_call_id: llmResponse.toolCalls[index]?.id,
          }),
        };
        if (trace.inlineData) {
          toolResultMessage.inlineData = trace.inlineData;
        }
        return toolResultMessage;
      }));

      try {
        const finalLlmResponse = await activeLlmRuntime.chat(messages, tools, {
          ...this.buildLlmRunOptions(),
          telemetry: this.buildTelemetry(input),
        });
        finalResponse = finalLlmResponse.content || finalResponse;
      } catch (error: unknown) {
        const err = asErrorLike(error);
        const message = error instanceof Error ? err.message : String(error);
        logger.warn('[Echo] ReAct loop failed, falling back to tool output', message);
      }
    }

    const turnStatus =
      blockedTools.length > 0 ? 'blocked' : permissionsRequested.length > 0 ? 'permission_pending' : 'success';
    if (turnStatus === 'success') {
      void getSharedProactivePushService().notifyTurnCompleted({
        sessionId: input.options.sessionId || 'default',
        title: 'Turn completed',
        summary: finalResponse.slice(0, 180),
        durationMs: Date.now() - input.startTime,
      });
    }

    return {
      response: finalResponse,
      status: turnStatus,
      toolCalls: traces.map((trace) => trace.toolCall),
      llmRaw: llmResponse.content,
      toolsExecuted,
      permissionsRequested,
      blockedTools,
    };
  }

  private listTools(category?: ToolCategory): ToolDefinition[] {
    return (category
      ? this.orchestrator.getSchemasForCategory(category)
      : this.orchestrator.listAllTools()) as unknown as ToolDefinition[];
  }

  private buildInitialMessages(prompt: string, lang?: string): ChatMessage[] {
    const systemParts = [
      'You are Zavorth Echo, an intelligent automation assistant. Analyze the request and use tools when a local action is required.',
      buildUntrustedContentFirewallInstruction(),
    ];
    if (lang && lang !== 'auto') {
      systemParts.push(`Obligatorily, you must respond in the language code '${lang.toLowerCase()}'.`);
    }
    return [
      {
        role: 'system',
        content: systemParts.join(' '),
      },
      { role: 'user', content: prompt },
    ];
  }

  private buildTelemetry(input: EchoExecutionLoopInput): LlmRunOptions['telemetry'] {
    return {
      surface: input.options.surface || 'echo',
      sessionId: input.options.sessionId || null,
      runId: input.correlation.runId || null,
      traceId: input.correlation.traceId || null,
    };
  }

  private buildInlineData(data: unknown): ChatMessage['inlineData'] | undefined {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return undefined;
    }
    const record = data as Record<string, unknown>;
    const base64 = typeof record.base64 === 'string' ? record.base64 : '';
    const mimeType = typeof record.mimeType === 'string' ? record.mimeType : '';
    if (!base64 || !mimeType) {
      return undefined;
    }
    return [{ mimeType, data: base64 }];
  }
}

export const ExecutionLoop = EchoExecutionLoop;
export type ExecutionLoop = EchoExecutionLoop;
