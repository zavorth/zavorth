/**
 * Desktop view types for Gateway data.
 *
 * These are the desktop's own shapes, not the wire protocol: the wire is the
 * canonical v4 protocol owned by `@zavorth/gateway-protocol`, and the renderer
 * receives canonical payloads through the IPC bridge. The desktop keeps a small
 * view layer so its stores do not depend on wire shapes they do not control.
 */

/** A connection identity; the desktop only names sessions, never wire ids. */
export type SessionId = string & { readonly __brand: unique symbol };
export type GroupId = string & { readonly __brand: unique symbol };
export type RowId = string & { readonly __brand: unique symbol };

/** How a room decides which member session answers a message. */
export type GroupRoutingPolicy = "everyone" | "lead" | "auto";

/** A row id for a transcript row the desktop renders. */
export type TranscriptRowId = RowId;

export type AgentSummary = {
  readonly id: string;
  readonly name: string;
  readonly role?: string;
  readonly isolationMode?: string;
  readonly modelProfile?: string;
  readonly description?: string;
};

export type SessionSummary = {
  readonly id: string;
  readonly title: string;
  readonly kind: "chat" | "room" | "swarm";
  readonly createdAt?: string;
  readonly updatedAt?: string;
  readonly status?: string;
  readonly modelProfile?: string;
};

export type GroupSummary = {
  readonly id: string;
  readonly name: string;
  readonly routing: GroupRoutingPolicy;
  readonly sessionIds: readonly string[];
  readonly leaderSessionId: string | null;
};

export type SessionSendResult = {
  readonly ok: boolean;
  readonly sessionId: string;
  readonly messageId?: string;
  readonly error?: string;
};

export type RoomSendResult = {
  readonly roomId: string;
  readonly policy: GroupRoutingPolicy;
  readonly reason: string;
  readonly recipients: readonly string[];
  readonly assignments: readonly {
    readonly sessionId: string;
    readonly ok: boolean;
    readonly error?: string;
  }[];
};

export type SessionHistoryResult = {
  readonly rows: readonly {
    readonly id: RowId;
    readonly role: "user" | "assistant" | "system";
    readonly text: string;
    readonly createdAt?: string;
  }[];
};

/**
 * The desktop store vocabulary. Only the names this facade can produce from a
 * canonical frame are delivered (`SUPPORTED_DESKTOP_EVENTS` in
 * `RendererGatewayClient.ts`); subscribing to another name is a no-op rather
 * than a stream that never arrives.
 */
export type DesktopStoreEventName =
  | "message.delta"
  | "message.complete"
  | "message.start"
  | "tool.start"
  | "tool.complete"
  | "session.info"
  | "session.snapshot"
  | "permission.request"
  | "room.routed"
  | "room.assignment"
  | "gateway.ready";

/** The client the desktop stores consume; a facade over the canonical wire. */
export type GatewayClient = {
  listAgents(args?: Record<string, unknown>): Promise<unknown>;
  listSessions(args?: Record<string, unknown>): Promise<unknown>;
  createSession(args: Record<string, unknown>): Promise<unknown>;
  sendMessage(args: Record<string, unknown>): Promise<unknown>;
  getSessionHistory(args: Record<string, unknown>): Promise<unknown>;
  subscribeSession(args: Record<string, unknown>): Promise<unknown>;
  listGroups(args?: Record<string, unknown>): Promise<unknown>;
  createGroup(args: Record<string, unknown>): Promise<unknown>;
  updateGroup(args: Record<string, unknown>): Promise<unknown>;
  sendRoomMessage(args: Record<string, unknown>): Promise<unknown>;
  listApprovals(args?: Record<string, unknown>): Promise<unknown>;
  resolveApproval(args: Record<string, unknown>): Promise<unknown>;
  on(event: DesktopStoreEventName, handler: (payload: unknown) => void): () => void;
};