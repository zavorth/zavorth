/**
 * AGUIAdapter — translates internal agent-run events into AG-UI 1.0 events
 * (Section 4.2 mapping table) and serializes them as SSE frames
 * (`data: {json}\n\n`).
 *
 * Fidelity rules enforced here:
 * - STATE_DELTA carries a RFC 6902 JSON Patch array (never an object).
 * - On interrupt, STATE_SNAPSHOT + MESSAGES_SNAPSHOT are emitted BEFORE the
 *   terminal frame (INTERRUPT, and RUN_FINISHED when the run ends).
 * - omitOptionalNulls is applied at the egress (serialization).
 */

import {
  firstString,
  firstValue,
  omitOptionalNulls,
  type AgentRunRuntimeEvent,
  type ISurfaceAdapter,
  type JsonPatchOperation,
  type OutputProtocol,
  type SurfaceAdapterCapabilities,
  type SurfacePayload,
  InternalRunEventTypes,
  normalizeInternalEventType,
} from './ISurfaceAdapter.js';

/** AG-UI 1.0 canonical event type names (subset used by Zavorth). */
export const AguiEventTypes = {
  RunStarted: 'RUN_STARTED',
  RunFinished: 'RUN_FINISHED',
  RunError: 'RUN_ERROR',
  TextMessageStart: 'TEXT_MESSAGE_START',
  TextMessageContent: 'TEXT_MESSAGE_CONTENT',
  TextMessageEnd: 'TEXT_MESSAGE_END',
  ToolCallStart: 'TOOL_CALL_START',
  ToolCallArgs: 'TOOL_CALL_ARGS',
  ToolCallEnd: 'TOOL_CALL_END',
  ToolCallResult: 'TOOL_CALL_RESULT',
  StateSnapshot: 'STATE_SNAPSHOT',
  StateDelta: 'STATE_DELTA',
  StepStarted: 'STEP_STARTED',
  StepFinished: 'STEP_FINISHED',
  Interrupt: 'INTERRUPT',
  MessagesSnapshot: 'MESSAGES_SNAPSHOT',
  ReasoningStart: 'REASONING_START',
  ReasoningDelta: 'REASONING_DELTA',
  ReasoningEnd: 'REASONING_END',
} as const;

export class AGUIAdapter implements ISurfaceAdapter {
  readonly protocol: OutputProtocol = 'ag-ui';

  readonly capabilities: SurfaceAdapterCapabilities = {
    supportsInterrupts: true,
    supportsStateDelta: true,
    supportsStateSnapshot: true,
    supportsSubagentEvents: false,
  };

  translate(event: AgentRunRuntimeEvent): SurfacePayload[] {
    const type = normalizeInternalEventType(event.type, event.payload);
    const payload = event.payload ?? {};
    switch (type) {
      case InternalRunEventTypes.RunStarted:
        return [this.frame(AguiEventTypes.RunStarted, {
          threadId: firstString(payload, ['threadId', 'sessionId', 'chatId']) ?? 'default-thread',
          runId: firstString(payload, ['runId', 'id']) ?? '',
        })];
      case InternalRunEventTypes.RunFinished:
        return [this.frame(AguiEventTypes.RunFinished, {
          threadId: firstString(payload, ['threadId', 'sessionId', 'chatId']) ?? 'default-thread',
          runId: firstString(payload, ['runId', 'id']) ?? '',
          usage: firstValue(payload, ['usage', 'tokens']),
        })];
      case InternalRunEventTypes.RunError:
        return [this.frame(AguiEventTypes.RunError, {
          message: firstString(payload, ['error', 'message']) ?? 'Unknown run error',
          runId: firstString(payload, ['runId', 'id']) ?? '',
        })];
      case InternalRunEventTypes.MessageStart:
        return [this.frame(AguiEventTypes.TextMessageStart, {
          messageId: this.messageId(payload),
          role: 'assistant',
        })];
      case InternalRunEventTypes.MessageContent:
        return [this.frame(AguiEventTypes.TextMessageContent, {
          messageId: this.messageId(payload),
          delta: typeof payload.delta === 'string' ? payload.delta : '',
        })];
      case InternalRunEventTypes.MessageEnd:
        return [this.frame(AguiEventTypes.TextMessageEnd, {
          messageId: this.messageId(payload),
        })];
      case InternalRunEventTypes.ToolStart: {
        const frames = [this.frame(AguiEventTypes.ToolCallStart, {
          toolCallId: this.toolCallId(payload),
          toolCallName: firstString(payload, ['toolName', 'name', 'tool']) ?? 'tool_execution',
        })];
        const args = firstValue(payload, ['args', 'toolArgs', 'parameters']);
        if (args !== undefined) {
          frames.push(this.frame(AguiEventTypes.ToolCallArgs, {
            toolCallId: this.toolCallId(payload),
            delta: typeof args === 'string' ? args : JSON.stringify(args),
          }));
        }
        return frames;
      }
      case InternalRunEventTypes.ToolArgs:
        return [this.frame(AguiEventTypes.ToolCallArgs, {
          toolCallId: this.toolCallId(payload),
          delta: this.argsDelta(payload),
        })];
      case InternalRunEventTypes.ToolEnd:
        return [this.frame(AguiEventTypes.ToolCallEnd, {
          toolCallId: this.toolCallId(payload),
        })];
      case InternalRunEventTypes.ToolResult:
        // Fidelity rule 3: TOOL_CALL_RESULT never carries subagentRunId.
        return [this.frame(AguiEventTypes.ToolCallResult, {
          toolCallId: this.toolCallId(payload),
          content: this.resultContent(payload),
        })];
      case InternalRunEventTypes.StateSnapshot:
        return [this.frame(AguiEventTypes.StateSnapshot, {
          snapshot: firstValue(payload, ['snapshot', 'state']) ?? {},
        })];
      case InternalRunEventTypes.StateDelta:
        return [this.frame(AguiEventTypes.StateDelta, {
          delta: this.jsonPatchArray(payload),
        })];
      case InternalRunEventTypes.StepStarted:
        return [this.frame(AguiEventTypes.StepStarted, {
          stepId: firstString(payload, ['stepId', 'step', 'executionId']) ?? 'step',
        })];
      case InternalRunEventTypes.StepFinished:
        return [this.frame(AguiEventTypes.StepFinished, {
          stepId: firstString(payload, ['stepId', 'step', 'executionId']) ?? 'step',
        })];
      case InternalRunEventTypes.Interrupt:
        return this.translateInterrupt(payload);
      case InternalRunEventTypes.MessagesSnapshot:
        return [this.frame(AguiEventTypes.MessagesSnapshot, {
          messages: firstValue(payload, ['messages']) ?? [],
        })];
      case InternalRunEventTypes.ReasoningDelta:
        return [this.frame(AguiEventTypes.ReasoningDelta, {
          messageId: this.messageId(payload),
          delta: typeof payload.delta === 'string' ? payload.delta : '',
        })];
      case InternalRunEventTypes.ReasoningEnd:
        return [this.frame(AguiEventTypes.ReasoningEnd, {
          messageId: this.messageId(payload),
        })];
      default:
        // Unknown/governance events have no AG-UI representation.
        return [];
    }
  }

  /** Serializes a payload as an AG-UI SSE frame with null-sanitization. */
  serialize(payload: SurfacePayload): string {
    const sanitized = omitOptionalNulls({ type: payload.type, ...(payload.data as Record<string, unknown>) });
    const dataLine = `data: ${JSON.stringify(sanitized)}\n`;
    // Last-Event-ID support: the envelope's monotonic sequence id rides on
    // the SSE id line so clients can reconnect with a cursor.
    if (typeof payload.id === 'number') {
      return `id: ${payload.id}\n${dataLine}\n`;
    }
    return `${dataLine}\n`;
  }

  /**
   * Fidelity rule 1: on interrupt, STATE_SNAPSHOT + MESSAGES_SNAPSHOT are
   * emitted BEFORE the INTERRUPT frame; RUN_FINISHED (when the run pauses
   * terminally for the client) comes last.
   */
  private translateInterrupt(payload: Record<string, unknown>): SurfacePayload[] {
    const frames: SurfacePayload[] = [];
    const state = firstValue(payload, ['state', 'snapshot']);
    if (state !== undefined) {
      frames.push(this.frame(AguiEventTypes.StateSnapshot, { snapshot: state }));
    }
    const messages = firstValue(payload, ['messages']);
    if (messages !== undefined) {
      frames.push(this.frame(AguiEventTypes.MessagesSnapshot, { messages }));
    }
    frames.push(this.frame(AguiEventTypes.Interrupt, {
      interruptId: firstString(payload, ['approvalId', 'interruptId', 'requestId']) ?? '',
      reason: firstString(payload, ['reason', 'riskClass']) ?? 'approval_required',
      pendingToolCallIds: this.pendingToolCallIds(payload),
      // Take-the-Wheel takeover context (scopes + preemption telemetry).
      ...(Array.isArray(payload.scopes) ? { scopes: payload.scopes } : {}),
      ...(typeof payload.preemptedCount === 'number' ? { preemptedCount: payload.preemptedCount } : {}),
    }));
    if (payload.runFinished === true) {
      frames.push(this.frame(AguiEventTypes.RunFinished, {
        threadId: firstString(payload, ['threadId', 'sessionId', 'chatId']) ?? 'default-thread',
        runId: firstString(payload, ['runId', 'id']) ?? '',
        usage: firstValue(payload, ['usage', 'tokens']),
      }));
    }
    return frames;
  }

  /** Fidelity rule 2: STATE_DELTA is a JSON Patch array, never an object. */
  private jsonPatchArray(payload: Record<string, unknown>): JsonPatchOperation[] {
    const raw = firstValue(payload, ['delta', 'patch']);
    if (Array.isArray(raw)) {
      return raw as JsonPatchOperation[];
    }
    if (raw !== undefined && raw !== null && typeof raw === 'object' && 'op' in (raw as object) && 'path' in (raw as object)) {
      return [raw as JsonPatchOperation];
    }
    return [];
  }

  private frame(type: string, data: Record<string, unknown>): SurfacePayload {
    return { type, data };
  }

  private messageId(payload: Record<string, unknown>): string {
    return firstString(payload, ['messageId', 'message_id', 'runId', 'id']) ?? 'message';
  }

  private toolCallId(payload: Record<string, unknown>): string {
    return firstString(payload, ['toolCallId', 'toolId', 'id']) ?? 'tool-call';
  }

  private argsDelta(payload: Record<string, unknown>): string {
    const args = firstValue(payload, ['args', 'toolArgs', 'parameters', 'delta']);
    return typeof args === 'string' ? args : JSON.stringify(args ?? {});
  }

  private resultContent(payload: Record<string, unknown>): unknown {
    const result = firstValue(payload, ['result', 'output', 'content']);
    if (result !== undefined) {
      return result;
    }
    const error = firstString(payload, ['error']);
    return error !== null ? { error } : null;
  }

  private pendingToolCallIds(payload: Record<string, unknown>): string[] {
    const raw = firstValue(payload, ['pendingToolCallIds', 'toolCallIds']);
    if (Array.isArray(raw)) {
      return raw.map((id) => String(id));
    }
    const single = firstString(payload, ['toolCallId', 'toolId']);
    return single !== null ? [single] : [];
  }
}
