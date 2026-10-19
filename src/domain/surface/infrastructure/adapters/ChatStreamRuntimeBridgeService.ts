import type { AgentRunRuntimeEventBus, AgentRunRuntimeEventType } from '../../../../runtime/agent/index.js';
import { ChatStreamSessionService } from '../../application/services/ChatStreamSessionService.js';
import type { ToolCallModel, ToolCallStatus } from '../../application/services/ChatStreamSessionService.js';

export class ChatStreamRuntimeBridgeService implements AgentRunRuntimeEventBus {
  private readonly chatStreamService: ChatStreamSessionService;

  constructor(chatStreamService?: ChatStreamSessionService) {
    this.chatStreamService = chatStreamService || ChatStreamSessionService.getInstance();
  }

  public async emit(type: AgentRunRuntimeEventType, payload: Record<string, unknown> = {}): Promise<void> {
    const sessionId = String(
      payload.sessionId || payload.surfaceChatId || payload.chatId || 'default_chat_session',
    ).trim();
    const runId = String(payload.runId || payload.executionId || '');

    if (type === 'agent.stream.assistant') {
      const delta = typeof payload.delta === 'string' ? payload.delta : '';
      const phase = String(payload.phase || '');
      if (delta && phase === 'delta') {
        this.chatStreamService.publishToken(sessionId, delta, runId);
      } else if (payload.done === true || phase === 'done') {
        this.chatStreamService.publishDone(sessionId, runId);
      }
    } else if (type === 'agent.stream.tool') {
      const toolName = String(payload.toolName || payload.name || payload.tool || 'tool_execution');
      const toolStatus: ToolCallStatus =
        payload.status === 'error' || payload.error
          ? 'error'
          : payload.status === 'success' || payload.done || payload.phase === 'done' || payload.executed
            ? 'success'
            : payload.status === 'pending'
              ? 'pending'
              : 'running';

      const toolCall: ToolCallModel = {
        id: String(payload.toolId || payload.id || `tc-${Date.now()}`),
        name: toolName,
        status: toolStatus,
        durationMs: typeof payload.durationMs === 'number' ? payload.durationMs : undefined,
        args: (payload.args || payload.toolArgs || payload.parameters) as Record<string, unknown> | string | undefined,
        result: (payload.result || payload.output) as Record<string, unknown> | string | undefined,
        error: typeof payload.error === 'string' ? payload.error : undefined,
      };
      this.chatStreamService.publishToolCall(sessionId, toolCall);
    } else if (type === 'agent.widget.stream') {
      const widgetId = String(payload.widgetId || payload.id || '');
      const channel = String(payload.channel || '');
      const content = payload.content ?? payload.value;
      if (widgetId && channel) {
        this.chatStreamService.publishWidget(sessionId, widgetId, channel, content);
      }
    } else if (type === 'agent.run.completed') {
      const replyText = typeof payload.replyText === 'string' ? payload.replyText : '';
      if (replyText) {
        this.chatStreamService.publishMessage(sessionId, {
          id: runId || `msg-${Date.now()}`,
          role: 'assistant',
          text: replyText,
        });
      }
      this.chatStreamService.publishDone(sessionId, runId);
    } else if (type === 'agent.execution.failed') {
      const errorMsg = typeof payload.error === 'string' ? payload.error : 'Execution failed';
      this.chatStreamService.publishMessage(sessionId, {
        id: runId || `msg-${Date.now()}`,
        role: 'assistant',
        text: `Error: ${errorMsg}`,
      });
      this.chatStreamService.publishDone(sessionId, runId);
    } else if (type === 'delegation.started' || type === 'delegation.tick' || type === 'delegation.heartbeat' || type === 'delegation.completed' || type === 'delegation.failed') {
      // Delegation streaming plane (P7.d): every delegation lifecycle event
      // becomes a live tool card in the chat surface, keyed by executionId
      // so updates land on the SAME card (in-place, never a flood).
      const toolCall: ToolCallModel = {
        id: String(payload.executionId || runId || `delegation-${Date.now()}`),
        name: String(payload.capabilityId || 'delegated_capability'),
        status: type === 'delegation.completed' ? 'success' : type === 'delegation.failed' ? 'error' : 'running',
        durationMs: typeof payload.durationMs === 'number' ? payload.durationMs : undefined,
        result: delegationCardDigest(type, payload),
        error: type === 'delegation.failed'
          ? String(payload.reason || 'Delegation failed')
          : undefined,
      };
      this.chatStreamService.publishToolCall(sessionId, toolCall);
    }
  }

  public snapshot(): unknown {
    return {
      source: 'ChatStreamRuntimeBridgeService',
      bridge: 'agent-runtime-events-to-chat-stream',
    };
  }
}

/** One-line digest for the delegation tool card's current state (P7.d). */
function delegationCardDigest(
  type: string,
  payload: Record<string, unknown>,
): string | undefined {
  if (type === 'delegation.started') {
    const transport = typeof payload.transportKind === 'string' ? ` (${payload.transportKind})` : '';
    return `Delegated to ${String(payload.agentId || 'agent')}${transport}`;
  }
  if (type === 'delegation.tick') {
    const seconds = typeof payload.durationMs === 'number'
      ? Math.round((payload.durationMs / 1000) * 10) / 10
      : 0;
    const rate = typeof payload.durationMs === 'number' && payload.durationMs > 0 && typeof payload.outputBytes === 'number'
      ? `${Math.round((payload.outputBytes / payload.durationMs) * 1000)}B/s`
      : `${String(payload.outputBytes ?? 0)}B`;
    const tail = typeof payload.tail === 'string' && payload.tail ? ` — ${payload.tail}` : '';
    return `Running · ${seconds}s · ${rate}${tail}`;
  }
  if (type === 'delegation.heartbeat') {
    const silentMs = typeof payload.silentMs === 'number' ? payload.silentMs : 0;
    return `Still active · silent for ${Math.round(silentMs / 100) / 10}s`;
  }
  if (type === 'delegation.completed') {
    const seconds = typeof payload.durationMs === 'number'
      ? Math.round((payload.durationMs / 1000) * 10) / 10
      : 0;
    return `Completed in ${seconds}s (${String(payload.outputBytes ?? 0)}B)`;
  }
  return undefined;
}
