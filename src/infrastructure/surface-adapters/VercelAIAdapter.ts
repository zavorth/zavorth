/**
 * VercelAIAdapter — serializes internal agent-run events into the Vercel AI
 * SDK Data Stream Protocol (Section 4.2 prefix table):
 *
 * - `0:` text delta          - `9:` tool-call start     - `a:` tool result
 * - `b:` tool-call args      - `2:` data/state snapshot - `e:` step finish
 * - `d:` run finish
 *
 * Fidelity rule 4: interrupts are materialized as a synthetic tool call whose
 * result carries `pendingToolCallIds` (the largest Vercel protocol gap).
 */

import {
  firstString,
  firstValue,
  omitOptionalNulls,
  type AgentRunRuntimeEvent,
  type ISurfaceAdapter,
  type OutputProtocol,
  type SurfaceAdapterCapabilities,
  type SurfacePayload,
  InternalRunEventTypes,
  normalizeInternalEventType,
} from './ISurfaceAdapter.js';

/** Vercel AI SDK Data Stream Protocol prefixes used by the adapter. */
export const VercelStreamPrefixes = {
  Text: '0:',
  Data: '2:',
  ToolCallStart: '9:',
  ToolCallArgs: 'b:',
  ToolCallResult: 'a:',
  StepFinish: 'e:',
  RunFinish: 'd:',
} as const;

/** Synthetic tool name used to materialize interrupts (fidelity rule 4). */
export const VERCEL_INTERRUPT_TOOL_NAME = 'agent_interrupt';

export class VercelAIAdapter implements ISurfaceAdapter {
  readonly protocol: OutputProtocol = 'vercel-ai';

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
        // The Vercel protocol has no run-start frame; run identity rides on
        // the first data frame so clients can correlate the stream.
        return [this.dataFrame('run-started', {
          runId: firstString(payload, ['runId', 'id']) ?? '',
          threadId: firstString(payload, ['threadId', 'sessionId', 'chatId']) ?? 'default-thread',
        })];
      case InternalRunEventTypes.RunFinished:
        return [this.frame(VercelStreamPrefixes.RunFinish, {
          finishReason: firstString(payload, ['finishReason']) ?? 'stop',
          usage: firstValue(payload, ['usage', 'tokens']) ?? {},
        })];
      case InternalRunEventTypes.RunError:
        return [this.frame(VercelStreamPrefixes.RunFinish, {
          finishReason: 'error',
          error: firstString(payload, ['error', 'message']) ?? 'Unknown run error',
        })];
      case InternalRunEventTypes.MessageStart:
        // No dedicated text-start prefix in the Data Stream Protocol.
        return [];
      case InternalRunEventTypes.MessageContent:
        return [this.frame(VercelStreamPrefixes.Text, typeof payload.delta === 'string' ? payload.delta : '')];
      case InternalRunEventTypes.MessageEnd:
        // Text blocks are implicitly closed by the next frame; nothing to emit.
        return [];
      case InternalRunEventTypes.ToolStart: {
        const frames = [this.frame(VercelStreamPrefixes.ToolCallStart, {
          toolCallId: this.toolCallId(payload),
          toolName: firstString(payload, ['toolName', 'name', 'tool']) ?? 'tool_execution',
        })];
        const args = firstValue(payload, ['args', 'toolArgs', 'parameters']);
        if (args !== undefined) {
          frames.push(this.frame(VercelStreamPrefixes.ToolCallArgs, this.argsString(args)));
        }
        return frames;
      }
      case InternalRunEventTypes.ToolArgs:
        return [this.frame(VercelStreamPrefixes.ToolCallArgs, this.argsString(firstValue(payload, ['args', 'toolArgs', 'parameters', 'delta'])))];
      case InternalRunEventTypes.ToolEnd:
        // Tool-call ends are implicit before the result frame.
        return [];
      case InternalRunEventTypes.ToolResult:
        // Fidelity rule 3: TOOL_CALL_RESULT never carries subagentRunId.
        return [this.frame(VercelStreamPrefixes.ToolCallResult, {
          toolCallId: this.toolCallId(payload),
          result: this.resultValue(payload),
        })];
      case InternalRunEventTypes.StateSnapshot:
        return [this.dataFrame('state-snapshot', firstValue(payload, ['snapshot', 'state']) ?? {})];
      case InternalRunEventTypes.StateDelta:
        // Fidelity rule 2: JSON Patch array (never serialized as an object).
        return [this.dataFrame('state-delta', this.jsonPatchArray(payload))];
      case InternalRunEventTypes.StepStarted:
        // No step-start prefix; steps are bounded by step-finish frames.
        return [];
      case InternalRunEventTypes.StepFinished:
        return [this.frame(VercelStreamPrefixes.StepFinish, {
          stepId: firstString(payload, ['stepId', 'step', 'executionId']),
          finishReason: firstString(payload, ['finishReason']) ?? 'stop',
        })];
      case InternalRunEventTypes.Interrupt:
        return this.translateInterrupt(payload);
      case InternalRunEventTypes.MessagesSnapshot:
        return [this.dataFrame('messages-snapshot', firstValue(payload, ['messages']) ?? [])];
      case InternalRunEventTypes.ReasoningDelta:
        // Fidelity: reasoning degrades to plain text on Vercel.
        return [this.frame(VercelStreamPrefixes.Text, typeof payload.delta === 'string' ? payload.delta : '')];
      case InternalRunEventTypes.ReasoningEnd:
        return [];
      default:
        return [];
    }
  }

  /** Serializes a payload as a prefixed Data Stream Protocol line. */
  serialize(payload: SurfacePayload): string {
    const type = payload.type;
    if (typeof payload.data === 'string' && type === VercelStreamPrefixes.Text) {
      return `${VercelStreamPrefixes.Text}${JSON.stringify(payload.data)}\n`;
    }
    if (typeof payload.data === 'string' && type === VercelStreamPrefixes.ToolCallArgs) {
      return `${VercelStreamPrefixes.ToolCallArgs}${JSON.stringify(payload.data)}\n`;
    }
    const sanitized = omitOptionalNulls(payload.data);
    return `${type}${JSON.stringify(sanitized)}\n`;
  }

  /**
   * Fidelity rule 4: interrupt is materialized as a synthetic tool call
   * (`agent_interrupt`) whose result carries `pendingToolCallIds`. Snapshots
   * precede the synthetic call (fidelity rule 1 ordering).
   */
  private translateInterrupt(payload: Record<string, unknown>): SurfacePayload[] {
    const frames: SurfacePayload[] = [];
    const state = firstValue(payload, ['state', 'snapshot']);
    if (state !== undefined) {
      frames.push(this.dataFrame('state-snapshot', state));
    }
    const messages = firstValue(payload, ['messages']);
    if (messages !== undefined) {
      frames.push(this.dataFrame('messages-snapshot', messages));
    }
    const toolCallId = `interrupt-${firstString(payload, ['approvalId', 'interruptId', 'requestId']) ?? 'pending'}`;
    frames.push(this.frame(VercelStreamPrefixes.ToolCallStart, {
      toolCallId,
      toolName: VERCEL_INTERRUPT_TOOL_NAME,
    }));
    frames.push(this.frame(VercelStreamPrefixes.ToolCallResult, {
      toolCallId,
      result: {
        pendingToolCallIds: this.pendingToolCallIds(payload),
        reason: firstString(payload, ['reason', 'riskClass']) ?? 'approval_required',
        // Take-the-Wheel takeover context (scopes + preemption telemetry).
        ...(Array.isArray(payload.scopes) ? { scopes: payload.scopes } : {}),
        ...(typeof payload.preemptedCount === 'number' ? { preemptedCount: payload.preemptedCount } : {}),
      },
    }));
    return frames;
  }

  /** Fidelity rule 2: STATE_DELTA is a JSON Patch array. */
  private jsonPatchArray(payload: Record<string, unknown>): unknown[] {
    const raw = firstValue(payload, ['delta', 'patch']);
    if (Array.isArray(raw)) {
      return raw;
    }
    if (raw !== undefined && raw !== null && typeof raw === 'object' && 'op' in (raw as object) && 'path' in (raw as object)) {
      return [raw];
    }
    return [];
  }

  private frame(prefix: string, data: unknown): SurfacePayload {
    return { type: prefix, data };
  }

  private dataFrame(kind: string, data: unknown): SurfacePayload {
    return { type: VercelStreamPrefixes.Data, data: { type: kind, data } };
  }

  private toolCallId(payload: Record<string, unknown>): string {
    return firstString(payload, ['toolCallId', 'toolId', 'id']) ?? 'tool-call';
  }

  private argsString(args: unknown): string {
    return typeof args === 'string' ? args : JSON.stringify(args ?? {});
  }

  private resultValue(payload: Record<string, unknown>): unknown {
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
