// Gateway Client — High-level API Implementation
// Uses a Transport (WebSocket) to communicate with the gateway.

import type {
  Transport,
  TransportConfig,
  GatewayClient,
  ConnectionState,
  GatewayReadyPayload,
  GatewayCapabilitiesResult,
  SessionId,
  SessionCreateResult,
  SessionHistoryResult,
  SessionSendResult,
  SessionRewindResult,
  AgentSummary,
  GroupCreateResult,
  GroupSummary,
  GroupListResult,
  RoomSendResult,
  McpCatalogResult,
  McpServerSummary,
  ApprovalListParams,
  ApprovalListResult,
  ApprovalResolveParams,
  ApprovalResolveResult,
  McpCostEstimate,
  McpCostCapLimits,
  SpendApprovalRequest,
  SpendApprovalResponse,
  SessionSummary,
  GatewayEventName,
  GatewayEventMap,
  ServerRequestMethod,
} from './transport.js';

import type {
  SessionCreateParams,
  SessionListParams,
  RuntimeConfigSetParams,
  RuntimeConfigSetResult,
  RuntimePromptSubmitParams,
  RuntimeSessionInterruptParams,
  RuntimeSessionPatchParams,
  RuntimeSessionPatchResult,
  SessionHistoryParams,
  SessionSendParams,
  SessionCloseParams,
  SessionDeleteParams,
  SessionRewindParams,
  AgentListParams,
  AgentListResult,
  AgentCreateParams,
  AgentUpdateParams,
  GroupCreateParams,
  GroupListParams,
  GroupSetLeaderParams,
  GroupUpdateParams,
  GroupDeleteParams,
  RoomSendParams,
  RoomHistoryParams,
  RoomHistoryResult,
  McpCatalogParams,
  McpServersAddParams,
  McpServersTestParams,
} from './protocol.js';

// ============================================================================
// Gateway Client Implementation
// ============================================================================

export class GatewayClientImpl implements GatewayClient {
  readonly #transport: Transport;
  #readyPromise: Promise<GatewayReadyPayload> | null = null;
  #readyResolver: ((value: GatewayReadyPayload) => void) | null = null;
  #capabilitiesCache: GatewayCapabilitiesResult | null = null;

  constructor(transport: Transport) {
    this.#transport = transport;

    // Listen for gateway.ready event
    this.#transport.on('gateway.ready', (payload) => {
      if (this.#readyResolver) {
        this.#readyResolver(payload as GatewayReadyPayload);
        this.#readyResolver = null;
      }
    });
  }

  get state(): ConnectionState {
    return this.#transport.state;
  }

  async connect(): Promise<void> {
    await this.#transport.connect();
  }

  async disconnect(): Promise<void> {
    await this.#transport.disconnect();
    this.#readyPromise = null;
    this.#readyResolver = null;
    this.#capabilitiesCache = null;
  }

  async waitUntilReady(): Promise<GatewayReadyPayload> {
    if (this.#readyPromise) {
      return this.#readyPromise;
    }

    this.#readyPromise = new Promise((resolve) => {
      this.#readyResolver = resolve;

      // Timeout after 30 seconds
      setTimeout(() => {
        if (this.#readyResolver) {
          this.#readyResolver = null;
          this.#readyPromise = null;
          // The socket is already connected and calls work; a slow host that
          // has not announced itself yet must not hang initialization forever.
          resolve(null as unknown as GatewayReadyPayload);
        }
      }, 30_000);
    });

    return this.#readyPromise;
  }

  async getCapabilities(): Promise<GatewayCapabilitiesResult> {
    if (this.#capabilitiesCache) {
      return this.#capabilitiesCache;
    }

    const result = await this.#transport.call('gateway.capabilities', {});
    this.#capabilitiesCache = result as GatewayCapabilitiesResult;
    return this.#capabilitiesCache;
  }

  // Event handling (delegates to transport)
  on(name: GatewayEventName, handler: (payload: unknown) => void): () => void {
    return this.#transport.on(name, handler);
  }

  onServerRequest(
    method: ServerRequestMethod,
    handler: (params: unknown) => Promise<unknown>
  ): () => void {
    return this.#transport.onServerRequest(method, handler);
  }

  // ============================================================================
  // Session Methods
  // ============================================================================

  async createSession(params: SessionCreateParams): Promise<SessionCreateResult> {
    return this.#transport.call('session.create', params);
  }

  async listSessions(params?: SessionListParams): Promise<{ sessions: readonly SessionSummary[]; total: number }> {
    return this.#transport.call('session.list', params ?? {});
  }

  /** Activates a session on the socket so its ready/runtime/hydrate frames replay. */
  async subscribeSession(params: { sessionId: SessionId; replayMode?: 'none' | 'state' | 'full' }): Promise<{ sessionId: string; replayMode: string }> {
    return this.#transport.call('subscribe', {
      sessionId: params.sessionId,
      replayMode: params.replayMode ?? 'full',
    });
  }

  async getSessionHistory(params: SessionHistoryParams): Promise<SessionHistoryResult> {
    return this.#transport.call('chat.history', params);
  }

  async sendMessage(params: SessionSendParams): Promise<SessionSendResult> {
    return this.#transport.call('chat.send', params);
  }

  async closeSession(sessionId: SessionId): Promise<void> {
    await this.#transport.call('session.close', { sessionId });
  }

  async deleteSession(sessionId: SessionId): Promise<void> {
    await this.#transport.call('session.delete', { sessionId });
  }

  async rewindSession(params: SessionRewindParams): Promise<SessionRewindResult> {
    return this.#transport.call('session.rewind', params);
  }

  // ============================================================================
  // Agent/Bot Methods
  // ============================================================================

  async listAgents(params?: AgentListParams): Promise<AgentListResult> {
    return this.#transport.call('agents.list', params ?? {});
  }

  async createAgent(params: AgentCreateParams): Promise<AgentSummary> {
    return this.#transport.call('agents.create', params);
  }

  async updateAgent(params: AgentUpdateParams): Promise<AgentSummary> {
    return this.#transport.call('agents.update', params);
  }

  // ============================================================================
  // Group/Room Methods
  // ============================================================================

  async createGroup(params: GroupCreateParams): Promise<GroupCreateResult> {
    return this.#transport.call('sessions.groups.create', params);
  }

  async listGroups(params?: GroupListParams): Promise<GroupListResult> {
    return this.#transport.call('sessions.groups.list', params ?? {});
  }

  async updateGroup(params: GroupUpdateParams): Promise<GroupSummary> {
    return this.#transport.call('sessions.groups.update', params);
  }

  async setGroupLeader(params: GroupSetLeaderParams): Promise<GroupSummary> {
    return this.#transport.call('sessions.groups.update', {
      groupId: params.groupId,
      leaderSessionId: params.leaderSessionId,
    });
  }

  async deleteGroup(params: GroupDeleteParams): Promise<void> {
    await this.#transport.call('sessions.groups.delete', params);
  }

  /**
   * Sends a message to a room. The host resolves the room's routing policy
   * and decides who answers - the client never fans out on its own.
   */
  async sendRoomMessage(params: RoomSendParams): Promise<RoomSendResult> {
    return this.#transport.call('room.send', params);
  }

  /**
   * Reads the room's own transcript. The host keeps what the room said, so a
   * surface that opens the room reads the conversation instead of an empty
   * screen.
   */
  async getRoomHistory(params: RoomHistoryParams): Promise<RoomHistoryResult> {
    return this.#transport.call('room.history', params);
  }

  // ============================================================================
  // MCP Methods
  // ============================================================================

  async getMcpCatalog(params?: McpCatalogParams): Promise<McpCatalogResult> {
    return this.#transport.call('mcp.catalog', params ?? {});
  }

  async addMcpServer(params: McpServersAddParams): Promise<McpServerSummary> {
    return this.#transport.call('mcp.servers.add', params);
  }

  async testMcpServer(params: McpServersTestParams): Promise<unknown> {
    return this.#transport.call('mcp.servers.test', params);
  }

  // ============================================================================
  // Approval Methods
  // ============================================================================

  async listApprovals(params?: ApprovalListParams): Promise<ApprovalListResult> {
    return this.#transport.call('approval.list', params ?? {});
  }

  async resolveApproval(params: ApprovalResolveParams): Promise<ApprovalResolveResult> {
    return this.#transport.call('approval.resolve', params);
  }

  // ============================================================================
  // Spend/Cost Approval Methods
  // ============================================================================

  async requestSpendApproval(request: SpendApprovalRequest): Promise<SpendApprovalResponse> {
    return this.#transport.call('mcp.spend.approve', request);
  }

  async getSpendApprovalStatus(requestId: string): Promise<SpendApprovalResponse | null> {
    return this.#transport.call('mcp.spend.status', { requestId });
  }

  // ============================================================================
  // MCP Cost Cap Methods
  // ============================================================================

  async getCostCapLimits(): Promise<McpCostCapLimits> {
    return this.#transport.call('mcp.cost.cap.get', {});
  }

  async setCostCapLimits(limits: Partial<McpCostCapLimits>): Promise<McpCostCapLimits> {
    return this.#transport.call('mcp.cost.cap.set', limits);
  }

  async estimateToolCost(serverId: string, toolName: string, args: Record<string, unknown>): Promise<McpCostEstimate> {
    return this.#transport.call('mcp.cost.estimate', { serverId, toolName, args });
  }

  // ============================================================================
  // Runtime Control Methods
  // ============================================================================
  // The Gateway control socket is the host's own surface (see
  // src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.ts).
  // These four methods are the only place the camelCase → snake_case
  // translation happens: the desktop asks in TypeScript, the wire stays
  // exactly what the Gateway serves.

  /**
   * Writes a GLOBAL Gateway setting (`config.set`, patches the config file).
   *
   * Wire keys the Gateway accepts today: `model` (value
   * `<model> --provider <provider>`) and `reasoning` (effort level).
   * Global means global — the handler ignores any session id. Per-session
   * writes go through {@link GatewayClientImpl.patchSession}.
   */
  async setRuntimeConfig(params: RuntimeConfigSetParams): Promise<RuntimeConfigSetResult> {
    return this.#transport.call('config.set', {
      ...(params.sessionId ? { session_id: params.sessionId } : {}),
      key: params.key,
      value: params.value,
    });
  }

  async patchSession(params: RuntimeSessionPatchParams): Promise<RuntimeSessionPatchResult> {
    return this.#transport.call('session.patch', {
      ...(params.sessionId ? { sessionId: params.sessionId } : {}),
      ...(params.label !== undefined ? { label: params.label } : {}),
      ...(params.workspaceHint !== undefined ? { workspaceHint: params.workspaceHint } : {}),
      ...(params.pinned !== undefined ? { pinned: params.pinned } : {}),
      ...(params.modelProfile !== undefined ? { modelProfile: params.modelProfile } : {}),
    });
  }

  async submitPrompt(params: RuntimePromptSubmitParams): Promise<SessionSendResult> {
    return this.#transport.call('chat.send', {
      sessionId: params.sessionId,
      message: params.message,
      platform: params.platform ?? 'desktop',
      ...(params.attachments && params.attachments.length > 0
        ? { attachments: params.attachments }
        : {}),
    });
  }

  async interruptSession(params: RuntimeSessionInterruptParams): Promise<void> {
    await this.#transport.call('chat.abort', {
      sessionId: params.sessionId,
    });
  }
}

// ============================================================================
// Factory Function
// ============================================================================

export function createGatewayClient(transport: Transport): GatewayClient {
  return new GatewayClientImpl(transport);
}
