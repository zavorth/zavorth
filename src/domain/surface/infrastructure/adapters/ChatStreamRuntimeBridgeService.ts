import type { AgentRunRuntimeEventBus, AgentRunRuntimeEventType } from '../../../../runtime/agent/index.js';
import { ChatStreamSessionService } from '../../application/services/ChatStreamSessionService.js';
import type {
  ChatStreamWidgetRenderPayload,
  ToolCallModel,
  ToolCallStatus,
} from '../../application/services/ChatStreamSessionService.js';

export class ChatStreamRuntimeBridgeService implements AgentRunRuntimeEventBus {
  private readonly chatStreamService: ChatStreamSessionService;

  constructor(chatStreamService?: ChatStreamSessionService) {
    this.chatStreamService = chatStreamService || ChatStreamSessionService.getInstance();
  }

  public async emit(type: AgentRunRuntimeEventType, payload: Record<string, unknown> = {}): Promise<void> {
    const sessionId = String(
      payload.sessionId || payload.surfaceChatId || payload.chatId || 'default_chat_session',
    ).trim();
    const runId = String(payload.runId || '');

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
    } else if (type === 'agent.widget.render') {
      const widgetPayload = payload.payload as Record<string, unknown> | undefined;
      if (widgetPayload) {
        const mode = widgetPayload.mode === 'text' ? 'text' : 'interactive';
        const sandbox = (widgetPayload.sandbox ?? {}) as Record<string, unknown>;
        const motion = (sandbox.motion ?? {}) as Record<string, unknown>;
        const widget: ChatStreamWidgetRenderPayload = {
          widgetId: String(widgetPayload.widgetId ?? `widget-${Date.now()}`),
          mode,
          title: String(widgetPayload.title ?? 'Generated surface'),
          final: payload.final === true,
          html: mode === 'interactive' ? String(sandbox.html ?? '') : undefined,
          css: mode === 'interactive' ? String(sandbox.css ?? '') : undefined,
          jsFunctions: mode === 'interactive' ? String(sandbox.jsFunctions ?? '') : undefined,
          jsExpressions: mode === 'interactive' ? String(sandbox.jsExpressions ?? '') : undefined,
          initialHeight: typeof sandbox.initialHeight === 'number' ? sandbox.initialHeight : undefined,
          motionToken: typeof motion.token === 'string' ? motion.token : 'none',
          motionDurationMs: typeof motion.durationMs === 'number' ? motion.durationMs : undefined,
          motionStaggerMs: typeof motion.staggerMs === 'number' ? motion.staggerMs : undefined,
          externalScripts: Array.isArray(widgetPayload.externalScripts)
            ? (widgetPayload.externalScripts as string[])
            : undefined,
          csp: (widgetPayload.csp ?? undefined) as ChatStreamWidgetRenderPayload['csp'],
          text: mode === 'text' ? String(widgetPayload.text ?? '') : undefined,
          reason: mode === 'text' ? String(widgetPayload.reason ?? '') : undefined,
        };
        this.chatStreamService.publishWidgetRender(sessionId, widget);
      }
    } else if (type === 'agent.execution.failed') {
      const errorMsg = typeof payload.error === 'string' ? payload.error : 'Execution failed';
      this.chatStreamService.publishMessage(sessionId, {
        id: runId || `msg-${Date.now()}`,
        role: 'assistant',
        text: `Error: ${errorMsg}`,
      });
      this.chatStreamService.publishDone(sessionId, runId);
    }
  }

  public snapshot(): unknown {
    return {
      source: 'ChatStreamRuntimeBridgeService',
      bridge: 'agent-runtime-events-to-chat-stream',
    };
  }
}
