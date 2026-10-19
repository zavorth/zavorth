import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { TokenCounter } from '../../../../monitoring/TokenCounter.js';
import type {
  ChatMessage,
  LlmResponse,
  ToolDefinition,
} from '../../../../providers/ILlmProvider.js';
import {
  containsUntrustedContentMarker,
  withUntrustedInputMetadata,
} from '../../../../security/UntrustedContent.js';
import { wrapToolOutputForLlm } from '../../../../security/ToolOutputTrust.js';

import { logger } from '../../../../logger.js';
import { errorMessage } from '../../../../utils/errorLike.js';
import { ZavorthUniversalToolCallingAdapterService } from '../../../../../src/domain/providers/infrastructure/llm/emulation/ZavorthUniversalToolCallingAdapterService.js';
import type { LlmRuntimeResult } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';

export type SupervisorGraphStatus = 'approved' | 'max_iterations' | 'failed';

export type SupervisorModelCallReceipt = {
  callId: string;
  /** Generator call that owns this tool-round continuation; null for roots. */
  parentCallId: string | null;
  step: 'generator' | 'tool-round' | 'critic';
  iteration: number;
  providerName: string | null;
  modelName: string | null;
  fallbackUsed: boolean | null;
  durationMs: number;
  toolCallCount: number;
  /** True when the tool calls were extracted from text output (shared emulation adapter). */
  emulated: boolean;
};

export type SupervisorGraphResult = {
  messages: ChatMessage[];
  task_goal: string;
  critic_feedback: string | null;
  is_approved: boolean;
  status: SupervisorGraphStatus;
  iterations: number;
  error: string | null;
  /** Parent/child receipt for every model call. */
  modelCalls?: SupervisorModelCallReceipt[];
  /** Canonical engine diagnostics when the injected runtime is the canonical one. */
  engine?: { contractVersion: string; instanceId: string } | null;
};

export type SupervisorGraphInput = {
  task_goal: string;
  initial_messages?: ChatMessage[];
};

export type SupervisorGraphDependencies = {
  llmRuntime: {
    chat(
      messages: ChatMessage[],
      tools?: ToolDefinition[],
      options?: {
        providerName?: string;
        modelName?: string;
        allowFallback?: boolean;
        fallbackOrder?: string[];
      },
    ): Promise<LlmResponse>;
    /** Canonical engine detail path (legacy overload) — used for receipts when available. */
    chatDetailed?(
      messages: ChatMessage[],
      tools?: ToolDefinition[],
      options?: {
        providerName?: string;
        modelName?: string;
        allowFallback?: boolean;
        fallbackOrder?: string[];
      },
    ): Promise<LlmRuntimeResult>;
    contractVersion?: string;
    instanceId?: string;
  };
  toolRuntime?: {
    getToolDefinitions(): ToolDefinition[];
    executeTool(toolName: string, args: unknown): Promise<string>;
  };
  providerName?: string;
  maxIterations?: number;
  maxToolRounds?: number;
  generatorDirectives?: string[];
  criticDirectives?: string[];
};

export type SupervisorGraphApp = {
  invoke(input: SupervisorGraphInput): Promise<SupervisorGraphResult>;
};

type GeneratorStepResult = {
  emittedMessages: ChatMessage[];
  error: string | null;
};

const DEFAULT_MAX_ITERATIONS = 5;
const DEFAULT_MAX_TOOL_ROUNDS = 4;
const GRAPH_EMULATION_ADAPTER = new ZavorthUniversalToolCallingAdapterService();

export function buildSupervisorGraph(dependencies: SupervisorGraphDependencies): SupervisorGraphApp {
  const maxIterations = Math.max(1, dependencies.maxIterations ?? DEFAULT_MAX_ITERATIONS);
  const maxToolRounds = Math.max(0, dependencies.maxToolRounds ?? DEFAULT_MAX_TOOL_ROUNDS);

  return {
    invoke: async (input: SupervisorGraphInput): Promise<SupervisorGraphResult> => {
      const state: SupervisorGraphResult = {
        messages: [...(input.initial_messages || [])],
        task_goal: input.task_goal,
        critic_feedback: null,
        is_approved: false,
        status: 'failed',
        iterations: 0,
        error: null,
        modelCalls: [],
        engine: dependencies.llmRuntime.contractVersion
          ? {
              contractVersion: dependencies.llmRuntime.contractVersion,
              instanceId: String(dependencies.llmRuntime.instanceId || ''),
            }
          : null,
      };

      for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
        state.iterations = iteration;
        const modelCallReceipts = state.modelCalls ?? [];

        const generatorStep = await runGeneratorStep(state, dependencies, maxToolRounds, modelCallReceipts);
        state.messages.push(...generatorStep.emittedMessages);

        if (generatorStep.error) {
          state.status = 'failed';
          state.error = generatorStep.error;
          return state;
        }

        state.critic_feedback = null;

        const criticStep = await runCriticStep(state, dependencies, modelCallReceipts);
        if (criticStep.error) {
          state.status = 'failed';
          state.error = criticStep.error;
          return state;
        }

        state.is_approved = criticStep.isApproved;
        state.critic_feedback = criticStep.feedback;

        if (criticStep.isApproved) {
          state.status = 'approved';
          return state;
        }
      }

      state.status = 'max_iterations';
      return state;
    },
  };
}

async function runGeneratorStep(
  state: SupervisorGraphResult,
  dependencies: SupervisorGraphDependencies,
  maxToolRounds: number,
  receipts: SupervisorModelCallReceipt[],
): Promise<GeneratorStepResult> {
  const toolDefinitions = dependencies.toolRuntime?.getToolDefinitions() || [];
  const workingMessages = trimMessagesForContext([
    {
      role: 'system',
      content: buildGeneratorPrompt(state.task_goal, dependencies.generatorDirectives),
    },
    ...state.messages,
    ...(state.critic_feedback
      ? [
          {
            role: 'user' as const,
            content: `Critic feedback: ${state.critic_feedback}\nCorrect the work and deliver a new complete answer.`,
          },
        ]
      : []),
  ]);

  const emittedMessages: ChatMessage[] = [];
  let toolRounds = 0;
  const generatorCall = await callSupervisorModel(receipts, {
    parentCallId: null,
    step: 'generator',
    iteration: state.iterations,
    dependencies,
    messages: workingMessages,
    tools: toolDefinitions.length > 0 ? toolDefinitions : undefined,
  });
  let response = generatorCall.response;
  let toolCalls = generatorCall.toolCalls;

  while (toolCalls.length > 0) {
    if (toolRounds >= maxToolRounds) {
      emittedMessages.push(toAssistantMessage(response));
      return {
        emittedMessages,
        error: 'Tool execution limit reached before the final answer.',
      };
    }

    const assistantMessage = toAssistantMessage(response);
    emittedMessages.push(assistantMessage);
    workingMessages.push(assistantMessage);

    for (const toolCall of toolCalls) {
      const toolResult = await executeToolCall(
        toolCall.name,
        toolCall.arguments,
        toolCall.id,
        dependencies,
        containsUntrustedContentMarker(workingMessages) || containsUntrustedContentMarker(toolCall.arguments),
      );
      emittedMessages.push(toolResult);
      workingMessages.push(toolResult);
    }

    toolRounds += 1;
    const continuation = await callSupervisorModel(receipts, {
      parentCallId: generatorCall.receipt.callId,
      step: 'tool-round',
      iteration: state.iterations,
      dependencies,
      messages: workingMessages,
      tools: toolDefinitions.length > 0 ? toolDefinitions : undefined,
    });
    response = continuation.response;
    toolCalls = continuation.toolCalls;
  }

  emittedMessages.push(toAssistantMessage(response));

  return {
    emittedMessages,
    error: null,
  };
}

/**
 * One supervised model call: prefers the canonical detail path (provider,
 * model and fallback visible for the receipt) and falls back to the plain
 * `chat` shape for narrow test doubles — both routes land on the same engine.
 */
async function callSupervisorModel(
  receipts: SupervisorModelCallReceipt[],
  input: {
    parentCallId: string | null;
    step: SupervisorModelCallReceipt['step'];
    iteration: number;
    dependencies: SupervisorGraphDependencies;
    messages: ChatMessage[];
    tools?: ToolDefinition[];
  },
): Promise<{ response: LlmResponse; toolCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }>; receipt: SupervisorModelCallReceipt; emulated: boolean }> {
  const startedAt = Date.now();
  const options = {
    providerName: input.dependencies.providerName,
  };
  const detail = typeof input.dependencies.llmRuntime.chatDetailed === 'function'
    ? await input.dependencies.llmRuntime.chatDetailed.call(
        input.dependencies.llmRuntime,
        input.messages,
        input.tools,
        options,
      )
    : null;
  const response = detail
    ? detail.response
    : await input.dependencies.llmRuntime.chat(input.messages, input.tools, options);
  const durationMs = Math.max(0, Date.now() - startedAt);

  let toolCalls = response.toolCalls;
  let emulated = false;
  if (toolCalls.length === 0 && input.step !== 'critic') {
    const parsed = GRAPH_EMULATION_ADAPTER.extractToolInvocations(response.content || '', {
      offeredTools: (input.tools || []).map((tool) => tool.name),
      offeredToolSchemas: new Map((input.tools || []).map((tool) => [tool.name.toLowerCase(), tool.parameters])),
    });
    if (parsed.hasToolCalls) {
      emulated = true;
      toolCalls = parsed.toolCalls.map((invocation) => ({
        id: invocation.id,
        name: invocation.name,
        arguments: invocation.parameters,
      }));
    }
  }

  const receipt: SupervisorModelCallReceipt = {
    callId: `supervisor-call-${receipts.length + 1}`,
    parentCallId: input.parentCallId,
    step: input.step,
    iteration: input.iteration,
    providerName: detail?.providerName ?? null,
    modelName: detail?.modelName ?? null,
    fallbackUsed: detail?.route.fallbackUsed ?? null,
    durationMs,
    toolCallCount: toolCalls.length,
    emulated,
  };
  receipts.push(receipt);
  return { response, toolCalls, receipt, emulated };
}

async function runCriticStep(
  state: SupervisorGraphResult,
  dependencies: SupervisorGraphDependencies,
  receipts: SupervisorModelCallReceipt[],
): Promise<{ isApproved: boolean; feedback: string | null; error: string | null }> {
  const generatorOutput =
    [...state.messages]
      .reverse()
      .find((message) => message.role === 'assistant' && String(message.content || '').trim().length > 0)
      ?.content || '';

  const criticCall = await callSupervisorModel(receipts, {
    parentCallId: null,
    step: 'critic',
    iteration: state.iterations,
    dependencies,
    messages: [
      {
        role: 'system',
        content: buildCriticPrompt(dependencies.criticDirectives),
      },
      {
        role: 'user',
        content: [
          `Original objective: ${state.task_goal}`,
          '',
          'Delivered work:',
          String(generatorOutput || ''),
          '',
          'Reply exactly with "APPROVED" if it is correct.',
          'If there is a problem, reply with what must be corrected, objectively and actionably.',
        ].join('\n'),
      },
    ],
    tools: undefined,
  });

  const criticContent = String(criticCall.response.content || '').trim();
  if (!criticContent) {
    return {
      isApproved: false,
      feedback: 'The critic did not return usable feedback.',
      error: null,
    };
  }

  return {
    isApproved: criticContent.toUpperCase() === 'APPROVED',
    feedback: criticContent.toUpperCase() === 'APPROVED' ? null : criticContent,
    error: null,
  };
}

/**
 * ZavorthControl controls - Vision In The Loop.
 *
 * Extracts image references from textual tool output and converts them into
 * InlineData for the provider VLM pipeline.
 *
 * Recognized patterns:
 *   Screenshot: C:\path\file.png (1920x1080px)
 *   Screenshot local: /tmp/capture.jpg
 *
 * Safety limits:
 *   - Maximum 10 MB per image.
 *   - Only known image extensions (.png, .jpg, .jpeg, .webp, .bmp).
 *   - Silent operation: I/O failures never interrupt the tool chain.
 */
const VISION_MAX_BYTES = 10 * 1024 * 1024; // 10 MB

const VISION_MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
};

export function extractVisionPayload(
  toolOutput: string,
): { mimeType: string; data: string } | null {
  const rawPath = extractScreenshotPath(toolOutput);
  if (!rawPath) return null;
  const ext = rawPath.slice(rawPath.lastIndexOf('.')).toLowerCase();
  const mimeType = VISION_MIME_MAP[ext];
  if (!mimeType) return null;

  try {
    if (!fs.existsSync(rawPath)) return null;
    if (!isAllowedVisionPath(rawPath)) return null;

    const stats = fs.statSync(rawPath);
    if (stats.size === 0 || stats.size > VISION_MAX_BYTES) return null;

    const buffer = fs.readFileSync(rawPath);
    return { mimeType, data: buffer.toString('base64') };
  } catch (error: unknown) {logger.warn('[Supervisor Graph] filesystem operation failed', error); return null; }
}

async function executeToolCall(
  toolName: string,
  args: unknown,
  toolCallId: string,
  dependencies: SupervisorGraphDependencies,
  influencedByUntrustedContent = false,
): Promise<ChatMessage> {
  if (!dependencies.toolRuntime) {
    return {
      role: 'tool',
      content: wrapToolOutputForLlm(toolName, 'Tool runtime is unavailable for this execution.', {
        source: 'supervisor_graph_tool_result',
        tool_call_id: toolCallId,
      }),
      toolCallId,
      toolName,
    };
  }

  try {
    const toolArgs = influencedByUntrustedContent
      ? withUntrustedInputMetadata(args, 'supervisor-graph-contained-untrusted-tool-output')
      : args;
    const result = await dependencies.toolRuntime.executeTool(toolName, toolArgs);
    const contentStr = String(result ?? '');
    const chatMsg: ChatMessage = {
      role: 'tool',
      content: wrapToolOutputForLlm(toolName, contentStr, {
        source: 'supervisor_graph_tool_result',
        tool_call_id: toolCallId,
      }),
      toolCallId,
      toolName,
    };

    // ZavorthControl controls: Computer vision injection
    const visionPayload = extractVisionPayload(contentStr);
    if (visionPayload) {
      chatMsg.inlineData = [visionPayload];
    }

    return chatMsg;
  } catch (error: unknown) {logger.warn('[Supervisor Graph] load operation failed', error);
    return {
      role: 'tool',
      content: wrapToolOutputForLlm(toolName, `TOOL EXECUTION ERROR: ${errorMessage(error)}`, {
        source: 'supervisor_graph_tool_result',
        tool_call_id: toolCallId,
      }),
      toolCallId,
      toolName,
    };
  }
}

function extractScreenshotPath(toolOutput: string): string | null {
  for (const line of toolOutput.split('\n')) {
    const trimmed = line.trim();
    const lower = trimmed.toLowerCase();
    const prefix = lower.startsWith('screenshot local:') ? 'Screenshot local:'.length
      : lower.startsWith('screenshot:') ? 'Screenshot:'.length
        : -1;
    if (prefix < 0) {
      continue;
    }
    const withoutLabel = trimmed.slice(prefix).trim();
    const parenIndex = withoutLabel.indexOf('(');
    const candidate = (parenIndex >= 0 ? withoutLabel.slice(0, parenIndex) : withoutLabel).trim();
    if (candidate) {
      return candidate;
    }
  }
  return null;
}

function toAssistantMessage(response: LlmResponse): ChatMessage {
  return {
    role: 'assistant',
    content: response.content,
    toolCalls: response.toolCalls,
  };
}

function trimMessagesForContext(messages: ChatMessage[]): ChatMessage[] {
  const trimmed = [...messages];

  while (
    trimmed.length > 6 &&
    TokenCounter.isApproachingLimit(
      trimmed.map((message) => String(message.content || '')).join('\n'),
      64_000,
    )
  ) {
    // ZavorthControl controls: Find a pair of messages to remove that does NOT contain
    // inlineData (screenshots), to avoid losing the visual payload.
    let spliceIndex = 1;
    while (spliceIndex < trimmed.length - 2) {
      const hasVision =
        trimmed[spliceIndex]?.inlineData?.length ||
        trimmed[spliceIndex + 1]?.inlineData?.length;
      if (!hasVision) break;
      spliceIndex += 1;
    }
    // If all remaining messages have vision data, remove them anyway
    // to avoid entering an infinite loop.
    trimmed.splice(spliceIndex, 2);
  }

  return trimmed;
}

function resolveAllowedVisionRoots(): string[] {
  const envRoots = String(process.env.ZAVORTH_GRAPH_VISION_ALLOWED_ROOTS || '')
    .split(path.delimiter)
    .map((entry) => entry.trim())
    .filter(Boolean);
  return Array.from(new Set([
    process.cwd(),
    os.tmpdir(),
    ...envRoots,
  ])).flatMap((root) => {
    try {
      return [fs.realpathSync(root)];
    } catch (error: unknown) {logger.warn('[Supervisor Graph] path resolution failed', error);
    return [path.resolve(root)];
  }
  });
}

function isAllowedVisionPath(candidatePath: string): boolean {
  let resolvedCandidate = '';
  try {
    resolvedCandidate = fs.realpathSync(candidatePath);
  } catch (error: unknown) {
    logger.warn('[Supervisor Graph] path resolution failed', error);
    // Fail-closed: an existing file whose real path cannot be resolved
    // (permissions, symlink loops, races) is NEVER read as vision payload.
    return false;
  }

  return resolveAllowedVisionRoots().some((root) => {
    const relative = path.relative(root, resolvedCandidate);
    return relative === '' || (Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative));
  });
}

function buildGeneratorPrompt(taskGoal: string, directives: string[] = []): string {
  const lines = [
    'You are the Zavorth generator agent.',
    `Objective: "${taskGoal}".`,
    'Build the best possible answer or solution for this objective.',
    'If you receive critic feedback, fully correct the delivery.',
    'Use tools only when they genuinely help complete the task.',
    'If system messages include operational workspace heuristics, treat them as priority signals for choosing strategy, paths, checks, and final delivery style.',
  ];

  if (directives.length > 0) {
    lines.push('Also follow these additional directives from the current profile:');
    lines.push(...directives.map((directive) => `- ${directive}`));
  }

  return lines.join('\n');
}

function buildCriticPrompt(directives: string[] = []): string {
  const lines = [
    'You are the Zavorth critic agent.',
    'Evaluate whether the work satisfies the objective with clarity, logic, and no hallucinations.',
  ];

  if (directives.length > 0) {
    lines.push('Use this additional rigor when deciding approval:');
    lines.push(...directives.map((directive) => `- ${directive}`));
  }

  return lines.join('\n');
}
