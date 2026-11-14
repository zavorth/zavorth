import { ipcMain, IpcMainInvokeEvent, BrowserWindow } from 'electron';
import { resolveGatewayConnectionProfile } from './ConnectionProfile.js';
import {
  createGatewayClient,
  WsTransport,
  type GatewayClient,
  type GatewayReadyPayload,
  type GatewayCapabilitiesResult,
  type SessionCreateParams,
  type SessionListParams,
  type SessionHistoryParams,
  type SessionSendParams,
  type SessionCloseParams,
  type SessionDeleteParams,
  type SessionRewindParams,
  type SessionCreateResult,
  type SessionListResult,
  type SessionHistoryResult,
  type SessionSendResult,
  type SessionRewindResult,
  type AgentListParams,
  type AgentListResult,
  type AgentSummary,
  type GroupCreateParams,
  type GroupListParams,
  type GroupSendParams,
  type GroupSetLeaderParams,
  type GroupSetPolicyParams,
  type GroupNoteParams,
  type GroupCreateResult,
  type GroupSummary,
  type GroupListResult,
  type GroupNoteResult,
  type McpCatalogParams,
  type McpCatalogResult,
  type McpServerSummary,
  type McpServersAddParams,
  type McpServersTestParams,
  type ApprovalPendingParams,
  type ApprovalPendingResult,
  type ApprovalRespondParams,
  type ApprovalRespondResult,
  type PendingApproval,
  type ApprovalScope,
  type SpendApprovalRequest,
  type SpendApprovalResponse,
  type McpCostEstimate,
  type McpCostCapLimits,
  type TranscriptRow,
  type TranscriptRowKind,
  type TranscriptAuthor,
  type GatewayEventName,
  type GatewayEventMap,
  type ConnectionState,
  type SessionId,
} from '@zavorth/gateway-client-core';

// ============================================================================
// Gateway IPC Channel Names
// ============================================================================

const GATEWAY_IPC_CHANNELS = {
  // Connection
  CONNECT: 'gateway:connect',
  DISCONNECT: 'gateway:disconnect',
  GET_STATE: 'gateway:get-state',
  WAIT_UNTIL_READY: 'gateway:wait-until-ready',
  GET_CAPABILITIES: 'gateway:get-capabilities',

  // Sessions
  SESSION_CREATE: 'gateway:session-create',
  SESSION_LIST: 'gateway:session-list',
  SESSION_HISTORY: 'gateway:session-history',
  SESSION_SEND: 'gateway:session-send',
  SESSION_CLOSE: 'gateway:session-close',
  SESSION_DELETE: 'gateway:session-delete',
  SESSION_REWIND: 'gateway:session-rewind',

  // Agents
  AGENTS_LIST: 'gateway:agents-list',

  // Groups/Rooms
  GROUP_CREATE: 'gateway:group-create',
  GROUP_LIST: 'gateway:group-list',
  GROUP_SEND: 'gateway:group-send',
  GROUP_SET_LEADER: 'gateway:group-set-leader',
  GROUP_SET_POLICY: 'gateway:group-set-policy',
  GROUP_ADD_NOTE: 'gateway:group-add-note',

  // MCP
  MCP_CATALOG: 'gateway:mcp-catalog',
  MCP_ADD_SERVER: 'gateway:mcp-add-server',
  MCP_TEST_SERVER: 'gateway:mcp-test-server',

  // Approvals
  APPROVAL_PENDING: 'gateway:approval-pending',
  APPROVAL_RESPOND: 'gateway:approval-respond',

  // Spend/Cost Approval
  SPEND_APPROVE: 'gateway:spend-approve',
  SPEND_STATUS: 'gateway:spend-status',
  COST_CAP_GET: 'gateway:cost-cap-get',
  COST_CAP_SET: 'gateway:cost-cap-set',
  COST_ESTIMATE: 'gateway:cost-estimate',

  // Events (main -> renderer)
  EVENT: 'gateway:event',
  SERVER_REQUEST: 'gateway:server-request',
  STATE_CHANGE: 'gateway:state-change',
} as const;

// ============================================================================
// Gateway IPC Bridge
// ============================================================================

let gatewayClient: GatewayClient | null = null;
let isInitialized = false;
let gatewayTransport: WsTransport | null = null;

export function initializeGatewayIpcBridge(mainWindow: BrowserWindow): () => void {
  if (isInitialized) {
    return () => {};
  }

  isInitialized = true;

  // Create WebSocket transport to gateway.
  // The control WebSocket lives on the Gateway host (default port 18789), not
  // on the AI gateway web app — the environment, then the stored connection
  // file, then the default decide which one this desktop talks to.
  const connectionProfile = resolveGatewayConnectionProfile();
  gatewayTransport = new WsTransport({
    clientId: `zavorth-main-${Date.now()}`,
    url: connectionProfile.url,
    ...(connectionProfile.token ? { token: connectionProfile.token } : {}),
    onStateChange: (state: ConnectionState) => {
      // Forward state changes to renderer if needed
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('gateway:state-change', { state });
      }
    },
    onEvent: (name: string, payload: unknown) => {
      // Forward events to renderer
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('gateway:event', { name, payload });
      }
    },
    onServerRequest: async (method: string, params: unknown): Promise<unknown> => {
      // Handle server requests (approvals, etc.) by forwarding to renderer
      // For now, return a default response
      console.warn(`[GatewayIpcBridge] Server request ${method} not handled`);
      return {};
    },
  });

  // Create gateway client using WebSocket transport
  gatewayClient = createGatewayClient(gatewayTransport);

  // Connect to gateway
  gatewayTransport.connect().catch((error: unknown) => {
    console.error('[GatewayIpcBridge] Failed to connect to gateway:', error);
  });

  // Register IPC handlers
  const ipcHandlers: Array<() => void> = [];

  // Connection handlers
  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.CONNECT, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.connect();
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.DISCONNECT, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.disconnect();
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.GET_STATE, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.state;
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.WAIT_UNTIL_READY, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.waitUntilReady();
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.GET_CAPABILITIES, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getCapabilities();
  }) as unknown as () => void);

  // Session handlers
  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_CREATE, async (_: IpcMainInvokeEvent, params: SessionCreateParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.createSession(params);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_LIST, async (_: IpcMainInvokeEvent, params?: SessionListParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.listSessions(params);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_HISTORY, async (_: IpcMainInvokeEvent, params: SessionHistoryParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getSessionHistory(params);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_SEND, async (_: IpcMainInvokeEvent, params: SessionSendParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.sendMessage(params);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_CLOSE, async (_: IpcMainInvokeEvent, sessionId: string) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.closeSession(sessionId as SessionId);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_DELETE, async (_: IpcMainInvokeEvent, sessionId: string) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.deleteSession(sessionId as SessionId);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_REWIND, async (_: IpcMainInvokeEvent, params: SessionRewindParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.rewindSession(params);
  }) as unknown as () => void);

  // Agent handlers
  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.AGENTS_LIST, async (_: IpcMainInvokeEvent, params?: AgentListParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.listAgents(params);
  }) as unknown as () => void);

  // Group handlers
  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.GROUP_CREATE, async (_: IpcMainInvokeEvent, params: GroupCreateParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.createGroup(params);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.GROUP_LIST, async (_: IpcMainInvokeEvent, params?: GroupListParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.listGroups(params);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.GROUP_SEND, async (_: IpcMainInvokeEvent, params: GroupSendParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.sendToGroup(params);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.GROUP_SET_LEADER, async (_: IpcMainInvokeEvent, params: GroupSetLeaderParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.setGroupLeader(params);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.GROUP_SET_POLICY, async (_: IpcMainInvokeEvent, params: GroupSetPolicyParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.setGroupPolicy(params);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.GROUP_ADD_NOTE, async (_: IpcMainInvokeEvent, params: GroupNoteParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.addGroupNote(params);
  }) as unknown as () => void);

  // MCP handlers
  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.MCP_CATALOG, async (_: IpcMainInvokeEvent, params?: McpCatalogParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getMcpCatalog(params);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.MCP_ADD_SERVER, async (_: IpcMainInvokeEvent, params: McpServersAddParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.addMcpServer(params);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.MCP_TEST_SERVER, async (_: IpcMainInvokeEvent, params: McpServersTestParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.testMcpServer(params);
  }) as unknown as () => void);

  // Approval handlers
  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.APPROVAL_PENDING, async (_: IpcMainInvokeEvent, params?: ApprovalPendingParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getPendingApprovals(params);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.APPROVAL_RESPOND, async (_: IpcMainInvokeEvent, params: ApprovalRespondParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.respondToApproval(params);
  }) as unknown as () => void);

  // Spend/Cost Approval handlers
  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.SPEND_APPROVE, async (_: IpcMainInvokeEvent, request: SpendApprovalRequest) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.requestSpendApproval(request);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.SPEND_STATUS, async (_: IpcMainInvokeEvent, requestId: string) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getSpendApprovalStatus(requestId);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.COST_CAP_GET, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getCostCapLimits();
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.COST_CAP_SET, async (_: IpcMainInvokeEvent, limits: Partial<McpCostCapLimits>) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.setCostCapLimits(limits);
  }) as unknown as () => void);

  ipcHandlers.push(ipcMain.handle(GATEWAY_IPC_CHANNELS.COST_ESTIMATE, async (_: IpcMainInvokeEvent, serverId: string, toolName: string, args: Record<string, unknown>) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.estimateToolCost(serverId, toolName, args);
  }) as unknown as () => void);

  // Cleanup function
  return () => {
    for (const handler of ipcHandlers) {
      handler();
    }
    if (gatewayClient) {
      gatewayClient.disconnect();
      gatewayClient = null;
    }
    if (gatewayTransport) {
      gatewayTransport.disconnect();
      gatewayTransport = null;
    }
    isInitialized = false;
  };
}

export function getGatewayClient(): GatewayClient | null {
  return gatewayClient;
}