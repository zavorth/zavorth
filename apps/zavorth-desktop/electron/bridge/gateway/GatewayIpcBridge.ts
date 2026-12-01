import { ipcMain, IpcMainInvokeEvent, BrowserWindow } from 'electron';
import {
  DESKTOP_DEVICE_IDENTITY_FILE,
  gatewayHttpBaseUrl,
  resolveGatewayConnectionProfile,
} from './ConnectionProfile.js';
import {
  loadOrCreateDesktopDeviceIdentity,
  publicKeyRawBase64UrlFromPem,
  type DesktopDeviceIdentity,
} from './DeviceIdentity.js';
import type { GatewayConnectionMetadata } from '../IpcContracts.js';
import {
  createGatewayClient,
  gatewayErrorCode,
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
  type GroupSetLeaderParams,
  type GroupUpdateParams,
  type GroupDeleteParams,
  type GroupCreateResult,
  type GroupSummary,
  type GroupListResult,
  type McpCatalogParams,
  type McpCatalogResult,
  type McpServerSummary,
  type McpServersAddParams,
  type McpServersTestParams,
  type ApprovalListParams,
  type ApprovalListResult,
  type ApprovalResolveParams,
  type ApprovalResolveResult,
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
  GET_CONNECTION_METADATA: 'gateway:get-connection-metadata',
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
  GROUP_UPDATE: 'gateway:group-update',
  GROUP_SET_LEADER: 'gateway:group-set-leader',
  GROUP_DELETE: 'gateway:group-delete',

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

  // Generic RPC (renderer -> main -> gateway)
  CALL: 'gateway:call',
  NOTIFY: 'gateway:notify',
  SERVER_RESPONSE: 'gateway:server-response',
} as const;

/** How long the host waits for the desktop to answer a server request. */
const SERVER_REQUEST_TIMEOUT_MS = 30_000;

// ============================================================================
// Gateway IPC Bridge
// ============================================================================

let gatewayClient: GatewayClient | null = null;
let isInitialized = false;
let gatewayTransport: WsTransport | null = null;
let gatewayConnectionMetadata: GatewayConnectionMetadata | null = null;

function resolveDesktopDeviceIdentitySafely(): DesktopDeviceIdentity | null {
  const overridePath = process.env.ZAVORTH_DESKTOP_DEVICE_IDENTITY_FILE?.trim();
  const identityPath = overridePath || DESKTOP_DEVICE_IDENTITY_FILE;
  try {
    return loadOrCreateDesktopDeviceIdentity(identityPath);
  } catch (error: unknown) {
    console.warn(
      '[GatewayIpcBridge] Failed to load or create desktop device identity; continuing without device metadata:',
      error,
    );
    return null;
  }
}

function buildSafeConnectionMetadata(
  identity: DesktopDeviceIdentity | null,
  gatewayUrl: string,
  hasToken: boolean,
): GatewayConnectionMetadata {
  let publicKeyBase64Url: string | null = null;
  if (identity) {
    try {
      publicKeyBase64Url = publicKeyRawBase64UrlFromPem(identity.publicKeyPem);
    } catch (error: unknown) {
      console.warn('[GatewayIpcBridge] Invalid device public key PEM; omitting public key metadata:', error);
    }
  }
  const deviceId = identity?.deviceId ?? null;
  const clientId = deviceId ? `zavorth-desktop-${deviceId.slice(0, 12)}` : `zavorth-main-${Date.now()}`;
  return {
    clientId,
    deviceId,
    publicKeyBase64Url,
    platform: process.platform,
    gatewayUrl,
    hasToken,
  };
}

/** A server request the renderer has not answered yet. */
type PendingServerRequest = {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
};

const pendingServerRequests = new Map<string, PendingServerRequest>();

export function initializeGatewayIpcBridge(mainWindow: BrowserWindow): () => void {
  if (isInitialized) {
    return () => {};
  }

  isInitialized = true;

  const sendToRenderer = (channel: string, payload: unknown): void => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, payload);
    }
  };

  // Create WebSocket transport to gateway.
  // The control WebSocket lives on the Gateway host (default port 18789), not
  // on the AI gateway web app — the environment, then the stored connection
  // file, then the default decide which one this desktop talks to.
  const connectionProfile = resolveGatewayConnectionProfile();
  const deviceIdentity = resolveDesktopDeviceIdentitySafely();
  gatewayConnectionMetadata = buildSafeConnectionMetadata(
    deviceIdentity,
    connectionProfile.url,
    Boolean(connectionProfile.token),
  );
  gatewayTransport = new WsTransport({
    clientId: gatewayConnectionMetadata.clientId,
    url: connectionProfile.url,
    httpBaseUrl: gatewayHttpBaseUrl(connectionProfile),
    ...(connectionProfile.token ? { token: connectionProfile.token } : {}),
    onStateChange: (state: ConnectionState) => {
      // Forward state changes to renderer if needed
      sendToRenderer('gateway:state-change', { state });
    },
    onEvent: (name: string, payload: unknown) => {
      // Forward events to renderer
      sendToRenderer('gateway:event', { name, payload });
    },
    onServerRequest: async (method: string, params: unknown): Promise<unknown> => {
      // The renderer owns the interaction: the request travels to it and the
      // answer comes back through 'gateway:server-response'. A renderer that
      // stays silent must not hold the host hostage, so the request expires.
      const requestId = `srv_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
      return new Promise<unknown>((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingServerRequests.delete(requestId);
          resolve({ handled: false, reason: 'The desktop did not answer this request.' });
        }, SERVER_REQUEST_TIMEOUT_MS);

        pendingServerRequests.set(requestId, { resolve, reject, timer });
        sendToRenderer('gateway:server-request', { requestId, method, params });
      });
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
  const registeredHandlerChannels: string[] = [];

  // `ipcMain.handle` returns nothing: the channel is what the cleanup needs.
  const registerHandler = (channel: string, handler: (...args: never[]) => unknown): void => {
    ipcMain.handle(
      channel,
      handler as unknown as (event: Electron.IpcMainInvokeEvent, ...args: unknown[]) => unknown,
    );
    registeredHandlerChannels.push(channel);
  };

  // Generic RPC: the renderer's transport speaks JSON-RPC through the main
  // process. Without this bridge every renderer call (sessions, agents,
  // rooms) would wait for a timeout that no one ever answers.
  const handleGatewayCall = (
    _event: Electron.IpcMainEvent,
    request: { id?: string; method?: string; params?: unknown },
  ): void => {
    const requestId = String(request?.id ?? '');
    const method = String(request?.method ?? '').trim();
    if (!requestId || !method) {
      sendToRenderer('gateway:response', {
        id: requestId,
        error: { code: -32600, message: 'gateway:call requires an id and a method.' },
      });
      return;
    }

    void (async () => {
      try {
        if (!gatewayTransport) throw new Error('Gateway transport not initialized');
        const result = await gatewayTransport.call(method, request?.params ?? {});
        sendToRenderer('gateway:response', { id: requestId, result });
      } catch (error: unknown) {
        // The code travels to the renderer: the surface classifies the failure
        // by code and shows a localized explanation, while the host's message
        // stays in the log.
        sendToRenderer('gateway:response', {
          id: requestId,
          error: {
            code: gatewayErrorCode(error) ?? -32603,
            message: error instanceof Error ? error.message : String(error),
          },
        });
      }
    })();
  };

  const handleGatewayNotify = (
    _event: Electron.IpcMainEvent,
    request: { method?: string; params?: unknown },
  ): void => {
    const method = String(request?.method ?? '').trim();
    if (!method) return;
    void gatewayTransport?.notify(method, request?.params ?? {}).catch((error: unknown) => {
      console.error('[GatewayIpcBridge] Notification failed:', error);
    });
  };

  const handleGatewayServerResponse = (
    _event: Electron.IpcMainEvent,
    response: { requestId?: string; result?: unknown; error?: { message?: string } },
  ): void => {
    const requestId = String(response?.requestId ?? '');
    const pending = pendingServerRequests.get(requestId);
    if (!pending) return;
    pendingServerRequests.delete(requestId);
    clearTimeout(pending.timer);
    if (response?.error) {
      pending.reject(new Error(response.error.message ?? 'The desktop failed to answer.'));
      return;
    }
    pending.resolve(response?.result);
  };

  ipcMain.on(GATEWAY_IPC_CHANNELS.CALL, handleGatewayCall);
  ipcMain.on(GATEWAY_IPC_CHANNELS.NOTIFY, handleGatewayNotify);
  ipcMain.on(GATEWAY_IPC_CHANNELS.SERVER_RESPONSE, handleGatewayServerResponse);
  ipcHandlers.push(() => {
    ipcMain.removeListener(GATEWAY_IPC_CHANNELS.CALL, handleGatewayCall);
    ipcMain.removeListener(GATEWAY_IPC_CHANNELS.NOTIFY, handleGatewayNotify);
    ipcMain.removeListener(GATEWAY_IPC_CHANNELS.SERVER_RESPONSE, handleGatewayServerResponse);
  });

  // Connection handlers
  registerHandler(GATEWAY_IPC_CHANNELS.CONNECT, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.connect();
  });

  registerHandler(GATEWAY_IPC_CHANNELS.DISCONNECT, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.disconnect();
  });

  registerHandler(GATEWAY_IPC_CHANNELS.GET_STATE, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.state;
  });

  registerHandler(GATEWAY_IPC_CHANNELS.GET_CONNECTION_METADATA, async () => {
    return gatewayConnectionMetadata;
  });

  registerHandler(GATEWAY_IPC_CHANNELS.WAIT_UNTIL_READY, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.waitUntilReady();
  });

  registerHandler(GATEWAY_IPC_CHANNELS.GET_CAPABILITIES, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getCapabilities();
  });

  // Session handlers
  registerHandler(GATEWAY_IPC_CHANNELS.SESSION_CREATE, async (_: IpcMainInvokeEvent, params: SessionCreateParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.createSession(params);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.SESSION_LIST, async (_: IpcMainInvokeEvent, params?: SessionListParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.listSessions(params);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.SESSION_HISTORY, async (_: IpcMainInvokeEvent, params: SessionHistoryParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getSessionHistory(params);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.SESSION_SEND, async (_: IpcMainInvokeEvent, params: SessionSendParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.sendMessage(params);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.SESSION_CLOSE, async (_: IpcMainInvokeEvent, sessionId: string) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.closeSession(sessionId as SessionId);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.SESSION_DELETE, async (_: IpcMainInvokeEvent, sessionId: string) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.deleteSession(sessionId as SessionId);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.SESSION_REWIND, async (_: IpcMainInvokeEvent, params: SessionRewindParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.rewindSession(params);
  });

  // Agent handlers
  registerHandler(GATEWAY_IPC_CHANNELS.AGENTS_LIST, async (_: IpcMainInvokeEvent, params?: AgentListParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.listAgents(params);
  });

  // Group handlers
  registerHandler(GATEWAY_IPC_CHANNELS.GROUP_CREATE, async (_: IpcMainInvokeEvent, params: GroupCreateParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.createGroup(params);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.GROUP_LIST, async (_: IpcMainInvokeEvent, params?: GroupListParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.listGroups(params);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.GROUP_UPDATE, async (_: IpcMainInvokeEvent, params: GroupUpdateParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.updateGroup(params);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.GROUP_SET_LEADER, async (_: IpcMainInvokeEvent, params: GroupSetLeaderParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.setGroupLeader(params);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.GROUP_DELETE, async (_: IpcMainInvokeEvent, params: GroupDeleteParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.deleteGroup(params);
  });

  // MCP handlers
  registerHandler(GATEWAY_IPC_CHANNELS.MCP_CATALOG, async (_: IpcMainInvokeEvent, params?: McpCatalogParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getMcpCatalog(params);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.MCP_ADD_SERVER, async (_: IpcMainInvokeEvent, params: McpServersAddParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.addMcpServer(params);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.MCP_TEST_SERVER, async (_: IpcMainInvokeEvent, params: McpServersTestParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.testMcpServer(params);
  });

  // Approval handlers
  registerHandler(GATEWAY_IPC_CHANNELS.APPROVAL_PENDING, async (_: IpcMainInvokeEvent, params?: ApprovalListParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.listApprovals(params);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.APPROVAL_RESPOND, async (_: IpcMainInvokeEvent, params: ApprovalResolveParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.resolveApproval(params);
  });

  // Spend/Cost Approval handlers
  registerHandler(GATEWAY_IPC_CHANNELS.SPEND_APPROVE, async (_: IpcMainInvokeEvent, request: SpendApprovalRequest) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.requestSpendApproval(request);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.SPEND_STATUS, async (_: IpcMainInvokeEvent, requestId: string) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getSpendApprovalStatus(requestId);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.COST_CAP_GET, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getCostCapLimits();
  });

  registerHandler(GATEWAY_IPC_CHANNELS.COST_CAP_SET, async (_: IpcMainInvokeEvent, limits: Partial<McpCostCapLimits>) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.setCostCapLimits(limits);
  });

  registerHandler(GATEWAY_IPC_CHANNELS.COST_ESTIMATE, async (_: IpcMainInvokeEvent, serverId: string, toolName: string, args: Record<string, unknown>) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.estimateToolCost(serverId, toolName, args);
  });

  // Cleanup function
  return () => {
    for (const handler of ipcHandlers) {
      handler();
    }
    for (const channel of registeredHandlerChannels) {
      ipcMain.removeHandler(channel);
    }
    for (const [, pending] of pendingServerRequests) {
      clearTimeout(pending.timer);
      pending.resolve({ handled: false, reason: 'The desktop closed the connection.' });
    }
    pendingServerRequests.clear();
    if (gatewayClient) {
      gatewayClient.disconnect();
      gatewayClient = null;
    }
    if (gatewayTransport) {
      gatewayTransport.disconnect();
      gatewayTransport = null;
    }
    gatewayConnectionMetadata = null;
    isInitialized = false;
  };
}

export function getGatewayClient(): GatewayClient | null {
  return gatewayClient;
}

export async function callGatewayRpc<T = unknown>(
  method: string,
  params?: Record<string, unknown>,
): Promise<T | null> {
  if (!gatewayTransport) return null;
  try {
    return (await gatewayTransport.call(method, params)) as T;
  } catch (err: unknown) {
    console.warn(`[GatewayIpcBridge] RPC ${method} failed:`, err);
    return null;
  }
}

export function getGatewayConnectionMetadata(): GatewayConnectionMetadata | null {
  return gatewayConnectionMetadata;
}

export function isGatewayIpcBridgeInitialized(): boolean {
  return isInitialized;
}