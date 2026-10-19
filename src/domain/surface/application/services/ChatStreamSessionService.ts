import { logger } from '../../../../logger.js';

export type ToolCallStatus = 'pending' | 'running' | 'success' | 'error';

export interface ToolCallModel {
  id: string;
  name: string;
  status: ToolCallStatus;
  durationMs?: number;
  args?: Record<string, unknown> | string;
  result?: Record<string, unknown> | string;
  error?: string;
}

export type ChatStreamEventType = 'token' | 'tool_call' | 'message' | 'done' | 'ping' | 'widget';

export interface ChatStreamEvent {
  id: string;
  type: ChatStreamEventType;
  sessionId: string;
  timestamp: number;
  payload: {
    token?: string;
    messageId?: string;
    toolCall?: ToolCallModel;
    message?: {
      id: string;
      role: 'user' | 'assistant' | 'system';
      text: string;
      toolCalls?: ToolCallModel[];
    };
    durationMs?: number;
    [key: string]: unknown;
  };
}

export class ChatStreamSessionService {
  private static instance: ChatStreamSessionService | null = null;
  private readonly listeners = new Map<string, Set<(event: ChatStreamEvent) => void>>();
  private readonly history = new Map<string, ChatStreamEvent[]>();
  private readonly MAX_HISTORY_PER_SESSION = 200;

  private constructor() {}

  public static getInstance(): ChatStreamSessionService {
    if (!ChatStreamSessionService.instance) {
      ChatStreamSessionService.instance = new ChatStreamSessionService();
    }
    return ChatStreamSessionService.instance;
  }

  public subscribe(
    sessionId: string,
    listener: (event: ChatStreamEvent) => void,
  ): () => void {
    const normSession = String(sessionId || 'default_chat_session').trim();
    if (!this.listeners.has(normSession)) {
      this.listeners.set(normSession, new Set());
    }
    const set = this.listeners.get(normSession)!;
    set.add(listener);

    return () => {
      set.delete(listener);
      if (set.size === 0) {
        this.listeners.delete(normSession);
      }
    };
  }

  public emitEvent(event: Omit<ChatStreamEvent, 'id' | 'timestamp'> & { id?: string; timestamp?: number }): void {
    const fullEvent: ChatStreamEvent = {
      id: event.id || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: event.timestamp || Date.now(),
      type: event.type,
      sessionId: event.sessionId,
      payload: event.payload,
    };

    // Store in history (bounded)
    const normSession = event.sessionId;
    if (!this.history.has(normSession)) {
      this.history.set(normSession, []);
    }
    const hist = this.history.get(normSession)!;
    hist.push(fullEvent);
    if (hist.length > this.MAX_HISTORY_PER_SESSION) {
      hist.shift();
    }

    const listeners = this.listeners.get(normSession);
    if (listeners && listeners.size > 0) {
      for (const listener of listeners) {
        try {
          listener(fullEvent);
        } catch (err) {
          logger.warn(`[ChatStreamSessionService] Listener error on session ${normSession}:`, err);
        }
      }
    }
  }

  public publishToken(sessionId: string, token: string, messageId?: string): void {
    this.emitEvent({
      type: 'token',
      sessionId,
      payload: { token, messageId },
    });
  }

  public publishToolCall(sessionId: string, toolCall: ToolCallModel): void {
    this.emitEvent({
      type: 'tool_call',
      sessionId,
      payload: { toolCall },
    });
  }

  public publishMessage(
    sessionId: string,
    message: { id: string; role: 'user' | 'assistant' | 'system'; text: string; toolCalls?: ToolCallModel[] },
  ): void {
    this.emitEvent({
      type: 'message',
      sessionId,
      payload: { message },
    });
  }

  public publishDone(sessionId: string, messageId: string, durationMs?: number): void {
    this.emitEvent({
      type: 'done',
      sessionId,
      payload: { messageId, durationMs },
    });
  }

  public publishWidget(sessionId: string, widgetId: string, channel: string, content: unknown): void {
    this.emitEvent({
      type: 'widget',
      sessionId,
      payload: { widgetId, channel, content },
    });
  }

  public getHistory(sessionId: string): ChatStreamEvent[] {
    const normSession = String(sessionId || '').trim();
    return [...(this.history.get(normSession) || [])];
  }

  public clearSession(sessionId: string): void {
    const normSession = String(sessionId || '').trim();
    this.history.delete(normSession);
    this.listeners.delete(normSession);
  }
}

export const chatStreamSessionService = ChatStreamSessionService.getInstance();
