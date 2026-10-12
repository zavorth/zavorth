/**
 * Consumer-owned port for chat stream sessions.
 *
 * The memory dreaming consolidation tier only needs subscription and
 * history reads; the legacy chat stream service stays behind this
 * structural mirror until its owning drain lands.
 */
export type ChatStreamEventLike = {
  id: string;
  type: string;
  sessionId: string;
  timestamp: number;
  payload: {
    token?: string;
    messageId?: string;
    toolCall?: {
      id: string;
      name: string;
      status: string;
      durationMs?: number;
      args?: Record<string, unknown> | string;
      result?: Record<string, unknown> | string;
      error?: string;
    };
    message?: {
      id: string;
      role: string;
      text: string;
      toolCalls?: unknown[];
    };
    durationMs?: number;
  };
};

export interface IChatStreamSessionReader {
  subscribe(sessionKey: string, listener: (event: ChatStreamEventLike) => void): () => void;
  getHistory(sessionId: string): readonly ChatStreamEventLike[];
}
