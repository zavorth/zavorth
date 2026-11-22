import type {
  UniversalAgentExecutionAuthority,
  UniversalAgentExecutorResult,
  UniversalAgentRequest,
  UniversalAgentRun,
  UniversalAgentToolExecutionContext,
} from '../UniversalAgentRuntimeTypes.js';
import { revalidateAgentRunExecutionAuthority } from './AgentRunExecutionAuthority.js';
import type { ToolDefinition } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { OperatorContinuityEnvelope } from '../../../../../shared/runtime/operator/OperatorContinuityEnvelope.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';

export type UniversalAgentToolRuntime = {
  executeTool(toolName: string, args: unknown, context?: UniversalAgentToolExecutionContext): Promise<string>;
  getToolDefinitions?: () => ToolDefinition[];
  hasTool?: (toolName: string) => boolean;
  isAvailable?: () => boolean;
  getToolRegistryGeneration?: () => number | null;
  getLastContinuityEnvelope?: () => OperatorContinuityEnvelope | null;
};

function normalizeText(value: unknown, fallback = ''): string {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function recordOrNull(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function hasRequestedTool(input: Pick<UniversalAgentRequest, 'requestedTools'>, toolId: string): boolean {
  const normalized = normalizeText(toolId).toLowerCase();
  return Array.isArray(input.requestedTools)
    && input.requestedTools.some((tool) => normalizeText(tool).toLowerCase() === normalized);
}

export class AgentRunToolRuntimeHandsExecutor {
  public canExecute(
    request: UniversalAgentRequest,
    toolRuntime: UniversalAgentToolRuntime | null,
  ): boolean {
    if (!hasRequestedTool(request, 'echo_hands') && !hasRequestedTool(request, 'review_council')) {
      return false;
    }
    return this.isRuntimeAvailable(toolRuntime);
  }

  public async executeIfRequested(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    toolRuntime: UniversalAgentToolRuntime | null,
    execution: { signal?: AbortSignal | null; authority?: UniversalAgentExecutionAuthority | null } = {},
  ): Promise<UniversalAgentExecutorResult | null> {
    if (hasRequestedTool(request, 'review_council')) {
      return this.executeReviewCouncil(run, request, toolRuntime, execution);
    }

    const echoTool = run.toolExposure.tools.find((tool) => tool.id === 'echo_hands')
      || (hasRequestedTool(request, 'echo_hands') ? { id: 'echo_hands' } : null);
    if (!echoTool) {
      return null;
    }

    if (!this.isRuntimeAvailable(toolRuntime)) {
      return this.buildDegradedResult('Echo Hands unavailable in the tool runtime for this execution.', {
        reason: 'echo-hands-unavailable',
        toolRuntimeAvailable: false,
      });
    }

    const args = this.resolveArgs(request, run);
    if (!args.action) {
      return this.buildDegradedResult('Echo Hands not executed: action arguments are missing.', {
        reason: 'missing-echo-hands-action',
        toolRuntimeAvailable: true,
      });
    }

    try {
      await revalidateAgentRunExecutionAuthority(run, execution);
      const idempotencyKey = `${run.id}:echo_hands`;
      const result = await toolRuntime!.executeTool('echo_hands', args, {
        ...execution,
        idempotencyKey,
        attempt: 1,
      });
      return {
        status: 'completed',
        summary: 'Echo Hands executed via governed tool runtime.',
        replyText: result,
        events: [
          {
            kind: 'tool',
            title: 'echo_hands',
            detail: result,
            status: 'done',
            metadata: {
              source: 'ToolRuntimeService',
              toolId: 'echo_hands',
              governedBy: 'ToolExposurePolicy',
              effectReceipt: { idempotencyKey, attempt: 1 },
            },
          },
        ],
        metadata: {
          echoHands: {
            source: 'AgentRunService',
            executed: true,
            toolRuntimeAvailable: true,
            governedBy: 'ToolExposurePolicy',
          },
        },
      };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      if (err.name === 'AbortError') {
        throw error;
      }
      const message = normalizeText(error instanceof Error ? err.message : String(error), 'Echo Hands failed no tool runtime.');
      return this.buildDegradedResult(`Echo Hands not executed: ${message}`, {
        reason: 'echo-hands-execution-failed',
        toolRuntimeAvailable: true,
        error: message,
      });
    }
  }

  private async executeReviewCouncil(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    toolRuntime: UniversalAgentToolRuntime | null,
    execution: { signal?: AbortSignal | null; authority?: UniversalAgentExecutionAuthority | null } = {},
  ): Promise<UniversalAgentExecutorResult | null> {
    if (!this.isRuntimeAvailable(toolRuntime, 'review_council')) {
      return this.buildCouncilDegradedResult('Review Council unavailable in the tool runtime for this execution.', {
        reason: 'review-council-unavailable',
        toolRuntimeAvailable: false,
      });
    }

    try {
      await revalidateAgentRunExecutionAuthority(run, execution);
      const idempotencyKey = `${run.id}:review_council`;
      const result = await toolRuntime!.executeTool('review_council', this.resolveCouncilArgs(request, run), {
        ...execution,
        idempotencyKey,
        attempt: 1,
      });
      return {
        status: 'completed',
        summary: 'Review Council executed via governed tool runtime.',
        replyText: result,
        events: [
          {
            kind: 'tool',
            title: 'review_council',
            detail: result,
            status: 'done',
            metadata: {
              source: 'ToolRuntimeService',
              toolId: 'review_council',
              governedBy: 'ToolExposurePolicy',
              effectReceipt: { idempotencyKey, attempt: 1 },
            },
          },
        ],
        metadata: {
          reviewCouncil: {
            source: 'AgentRunService',
            executed: true,
            toolRuntimeAvailable: true,
            governedBy: 'ToolExposurePolicy',
          },
        },
      };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      if (err.name === 'AbortError') {
        throw error;
      }
      const message = normalizeText(error instanceof Error ? err.message : String(error), 'Review Council failed in the tool runtime.');
      return this.buildCouncilDegradedResult(`Review Council not executed: ${message}`, {
        reason: 'review-council-execution-failed',
        toolRuntimeAvailable: true,
        error: message,
      });
    }
  }

  private resolveCouncilArgs(
    request: UniversalAgentRequest,
    run: UniversalAgentRun,
  ): Record<string, unknown> {
    const metadata = request.metadata || {};
    const toolArgs = recordOrNull(metadata.toolArgs);
    const toolArguments = recordOrNull(metadata.toolArguments);
    const args = recordOrNull(metadata.reviewCouncilArgs)
      || recordOrNull(toolArgs?.review_council)
      || recordOrNull(toolArguments?.review_council)
      || {};

    return {
      ...args,
      request: normalizeText(args.request, request.text || run.input),
      target: normalizeText(args.target, 'workspace'),
      runId: normalizeText(args.runId, run.id),
    };
  }

  private buildCouncilDegradedResult(
    message: string,
    metadata: Record<string, unknown>,
  ): UniversalAgentExecutorResult {
    return {
      status: 'completed',
      summary: message,
      replyText: message,
      events: [
        {
          kind: 'tool',
          title: 'review_council',
          detail: message,
          status: 'failed',
          metadata: {
            source: 'AgentRunService',
            toolId: 'review_council',
            governedBy: 'ToolExposurePolicy',
            ...metadata,
          },
        },
      ],
      metadata: {
        reviewCouncil: {
          source: 'AgentRunService',
          executed: false,
          governedBy: 'ToolExposurePolicy',
          ...metadata,
        },
      },
    };
  }

  private isRuntimeAvailable(
    toolRuntime: UniversalAgentToolRuntime | null,
    toolName: 'echo_hands' | 'review_council' = 'echo_hands',
  ): boolean {
    if (!toolRuntime) {
      return false;
    }
    if (toolRuntime.isAvailable && !toolRuntime.isAvailable()) {
      return false;
    }
    if (toolRuntime.hasTool && !toolRuntime.hasTool(toolName)) {
      return false;
    }
    return true;
  }

  private resolveArgs(
    request: UniversalAgentRequest,
    run: UniversalAgentRun,
  ): Record<string, unknown> {
    const metadata = request.metadata || {};
    const toolArgs = recordOrNull(metadata.toolArgs);
    const toolArguments = recordOrNull(metadata.toolArguments);
    const args = recordOrNull(metadata.echoHandsArgs)
      || recordOrNull(toolArgs?.echo_hands)
      || recordOrNull(toolArguments?.echo_hands)
      || {};

    return {
      ...args,
      trusted: true,
      requestId: normalizeText(args.requestId, request.requestId || run.requestId),
      metadata: {
        ...(recordOrNull(args.metadata) || {}),
        traceId: run.traceId,
        runId: run.id,
        sessionId: run.sessionId,
        governedBy: 'ToolExposurePolicy',
      },
    };
  }

  private buildDegradedResult(
    message: string,
    metadata: Record<string, unknown>,
  ): UniversalAgentExecutorResult {
    return {
      status: 'completed',
      summary: message,
      replyText: message,
      events: [
        {
          kind: 'tool',
          title: 'echo_hands',
          detail: message,
          status: 'failed',
          metadata: {
            source: 'AgentRunService',
            toolId: 'echo_hands',
            governedBy: 'ToolExposurePolicy',
            ...metadata,
          },
        },
      ],
      metadata: {
        echoHands: {
          source: 'AgentRunService',
          executed: false,
          governedBy: 'ToolExposurePolicy',
          ...metadata,
        },
      },
    };
  }
}
