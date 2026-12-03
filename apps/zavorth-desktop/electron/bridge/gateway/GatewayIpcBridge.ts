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
import { dispatchGatewayRpc, type GatewayRpcRequest } from './GatewayRpcRouter.js';
import { issueGatewayRealtimeTicket } from './GatewayRealtimeTicket.js';
import {
  loadDesktopProfileRegistry,
  saveDesktopProfileRegistry,
  type DesktopGatewayProfile,
  type DesktopProfileRegistry,
} from './DesktopProfileRegistry.js';
import {
  ProfileBackendManager,
  type ProfileBackendLauncher,
} from './ProfileBackendManager.js';
import {
  createBackendPoolManager,
  stopManagedPoolProcess,
  waitForManagedPoolProcessExit,
  type BackendPoolManager,
  type ManagedPoolProcess,
} from '../BackendPoolManager.js';
import {
  GATEWAY_IPC_CHANNELS,
  IPC_CHANNELS,
  type GatewayConnectionMetadata,
  type GatewayEndpointDescriptor,
  type GatewayEndpointProbeResult,
  type GatewaySwitchRequest,
  type GatewaySwitchResult,
  type GatewayStatusPayload,
  type ProfileDescriptor,
  type ProfileEnsureBackendRequest,
  type ProfileEnsureBackendResult,
  type ProfileSwitchResult,
  type ProfileUpsertRequest,
} from '../IpcContracts.js';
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
// Gateway IPC Bridge
// ============================================================================

let gatewayClient: GatewayClient | null = null;
let isInitialized = false;
let gatewayTransport: WsTransport | null = null;
let gatewayConnectionMetadata: GatewayConnectionMetadata | null = null;

const SERVER_REQUEST_TIMEOUT_MS = 30_000;

function normalizeTransportSessionId(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return payload;
  }
  const record = payload as Record<string, unknown>;
  if (typeof record.sessionId !== 'string' && typeof record.session_id === 'string') {
    const { session_id: sessionId, ...rest } = record;
    return { ...rest, sessionId };
  }
  return payload;
}

function resolveDesktopDeviceIdentitySafely(): DesktopDeviceIdentity | null {
  const identityPath = process.env.ZAVORTH_DESKTOP_DEVICE_IDENTITY_FILE?.trim() || DESKTOP_DEVICE_IDENTITY_FILE;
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

type PendingServerRequest = {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
};

export interface GatewayIpcBridgeOptions {
  readonly backendPool?: BackendPoolManager<ManagedPoolProcess>;
  readonly profileLauncher?: ProfileBackendLauncher;
}

export function initializeGatewayIpcBridge(
  mainWindow: BrowserWindow,
  options?: GatewayIpcBridgeOptions,
): () => void {
  if (isInitialized) {
    return () => {};
  }

  isInitialized = true;

  const sendToRenderer = (channel: string, payload: unknown): void => {
    if (mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
    mainWindow.webContents.send(channel, payload);
  };

  const ownsBackendPool = !options?.backendPool;
  const backendPool =
    options?.backendPool ??
    createBackendPoolManager<ManagedPoolProcess>({
      stopChild: stopManagedPoolProcess,
      waitForExit: waitForManagedPoolProcessExit,
    });
  const profileBackendManager = new ProfileBackendManager(backendPool, options?.profileLauncher);

  // Create WebSocket transport to gateway.
  // The control WebSocket lives on the Gateway host (default port 18789), not
  // on the AI gateway web app — the environment, then the stored connection
  // file, then the default decide which one this desktop talks to.
  const connectionProfile = resolveGatewayConnectionProfile();
  const deviceIdentity = resolveDesktopDeviceIdentitySafely();
  let profileRegistry: DesktopProfileRegistry = loadDesktopProfileRegistry(connectionProfile);
  let activeConnection = profileRegistry.profiles.find(
    (profile) => profile.id === profileRegistry.activeProfileId,
  ) ?? profileRegistry.profiles[0];
  activeGatewayConnection = activeConnection;
  let activeUrl = activeConnection.url;
  let activeProfileId = activeConnection.id;
  let connectionMutationSequence = 0;
  const pendingServerRequests = new Map<string, PendingServerRequest>();

  const registeredEndpoints: GatewayEndpointDescriptor[] = profileRegistry.profiles.map((profile) => ({
    id: `profile-${profile.id}`,
    label: profile.label,
    url: profile.url,
    port: (() => {
      try {
        const parsed = new URL(profile.url);
        return parsed.port ? Number(parsed.port) : 0;
      } catch {
        return 0;
      }
    })(),
    isDefault: profile.isDefault,
  }));

  const registeredProfiles: ProfileDescriptor[] = profileRegistry.profiles.map((profile) => ({
    id: profile.id,
    label: profile.label,
    url: profile.url,
    ...(profile.kind ? { kind: profile.kind } : {}),
    ...(profile.managedLocal ? { managedLocal: profile.managedLocal } : {}),
    isDefault: profile.isDefault,
  }));
  profileBackendManager.syncRemoteProfiles(profileRegistry.profiles);

  const buildTransport = (
    profile: DesktopGatewayProfile,
    options?: { readonly connectTimeoutMs?: number; readonly onState?: (state: ConnectionState) => void },
  ) => {
    const transport = new WsTransport({
      clientId:
        gatewayConnectionMetadata?.clientId ??
        buildSafeConnectionMetadata(deviceIdentity, profile.url, Boolean(profile.token)).clientId,
      url: profile.url,
      httpBaseUrl: gatewayHttpBaseUrl(profile),
      ...(typeof options?.connectTimeoutMs === 'number' ? { connectTimeout: options.connectTimeoutMs } : {}),
      ...(profile.token ? { token: profile.token } : {}),
      onStateChange: (state: ConnectionState) => {
        options?.onState?.(state);
        if (state === 'connected') {
          profileBackendManager.touchProfile(profile);
        }
        if (gatewayTransport === transport && mainWindow && !mainWindow.isDestroyed()) {
          sendToRenderer(GATEWAY_IPC_CHANNELS.STATE_CHANGE, { state });
        }
      },
      onEvent: (name: string, payload: unknown) => {
        profileBackendManager.touchProfile(profile);
        if (gatewayTransport === transport && mainWindow && !mainWindow.isDestroyed()) {
          sendToRenderer(GATEWAY_IPC_CHANNELS.EVENT, {
            name,
            payload: normalizeTransportSessionId(payload),
          });
        }
      },
      onServerRequest: async (method: string, params: unknown): Promise<unknown> => {
        profileBackendManager.touchProfile(profile);
        if (gatewayTransport !== transport) {
          throw new Error('The gateway connection is no longer active');
        }
        if (mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) {
          throw new Error('The main workspace cannot answer gateway server requests');
        }
        const requestId = `srv_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
        return new Promise<unknown>((resolve, reject) => {
          const timer = setTimeout(() => {
            pendingServerRequests.delete(requestId);
            resolve({ handled: false, reason: 'The desktop did not answer this request.' });
          }, SERVER_REQUEST_TIMEOUT_MS);
          (timer as { unref?: () => void }).unref?.();
          pendingServerRequests.set(requestId, { resolve, reject, timer });
          sendToRenderer(GATEWAY_IPC_CHANNELS.SERVER_REQUEST, { requestId, method, params });
        });
      },
    });
    return { transport, client: createGatewayClient(transport) };
  };

  const updateConnectionMetadata = (profile: DesktopGatewayProfile): void => {
    const nextMetadata = buildSafeConnectionMetadata(
      deviceIdentity,
      profile.url,
      Boolean(profile.token),
    );
    gatewayConnectionMetadata = {
      ...nextMetadata,
      clientId: gatewayConnectionMetadata?.clientId ?? nextMetadata.clientId,
    };
  };

  updateConnectionMetadata(activeConnection);
  const initial = buildTransport(activeConnection);
  gatewayTransport = initial.transport;
  gatewayClient = initial.client;

  const currentConnectionStatus = (ready?: GatewayReadyPayload): GatewayStatusPayload => {
    const connected = gatewayClient?.state === 'connected';
    let activePort = 0;
    try {
      activePort = Number(new URL(activeUrl).port) || 0;
    } catch {
      activePort = 0;
    }
    return {
      connected,
      url: activeUrl,
      activePort,
      mode: connected ? 'live-gateway' : 'disconnected',
      profileName: activeProfileId,
      deviceId: gatewayConnectionMetadata?.deviceId ?? null,
      ...(ready?.capabilities?.protocolVersion
        ? { serverVersion: String(ready.capabilities.protocolVersion) }
        : {}),
    };
  };

  const rejectPendingServerRequests = (reason: string): void => {
    for (const pending of pendingServerRequests.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
    }
    pendingServerRequests.clear();
  };

  const activateConnection = async (
    nextConnection: DesktopGatewayProfile,
    nextRegistry: DesktopProfileRegistry,
  ): Promise<GatewayReadyPayload> => {
    const operation = ++connectionMutationSequence;
    let rejectEarly: ((err: Error) => void) | null = null;
    const candidate = buildTransport(nextConnection, {
      connectTimeoutMs: 1800,
      onState: (state) => {
        if (rejectEarly && (state === 'reconnecting' || state === 'failed')) {
          rejectEarly(new Error(`Gateway connection failed (${state})`));
        }
      },
    });
    let stepTimer: ReturnType<typeof setTimeout> | null = null;
    const raceBounded = async <T>(promise: Promise<T>, label: string): Promise<T> => {
      return Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          rejectEarly = reject;
          stepTimer = setTimeout(() => reject(new Error(label)), 1800);
          if (typeof (stepTimer as { unref?: () => void }).unref === 'function') {
            stepTimer.unref();
          }
        }),
      ]).finally(() => {
        rejectEarly = null;
        if (stepTimer) {
          clearTimeout(stepTimer);
          stepTimer = null;
        }
      });
    };

    try {
      await raceBounded(candidate.transport.connect(), 'Gateway connect timed out');
      const ready = await raceBounded(candidate.client.waitUntilReady(), 'Gateway readiness timed out');
      if (!ready) throw new Error('Gateway readiness was not announced');
      if (operation !== connectionMutationSequence) throw new Error('Connection switch was superseded');
      saveDesktopProfileRegistry(nextRegistry);

      const previousClient = gatewayClient;
      gatewayTransport = candidate.transport;
      gatewayClient = candidate.client;
      activeConnection = nextConnection;
      activeGatewayConnection = nextConnection;
      activeUrl = nextConnection.url;
      activeProfileId = nextConnection.id;
      updateConnectionMetadata(nextConnection);
      profileRegistry = nextRegistry;
      rejectPendingServerRequests('The active gateway connection changed');
      try {
        await previousClient?.disconnect();
      } catch (error) {
        console.warn('[GatewayIpcBridge] Failed to close the previous gateway connection:', error);
      }
      return ready;
    } catch (error) {
      if (stepTimer) clearTimeout(stepTimer);
      try {
        await candidate.transport.disconnect();
      } catch (disconnectError) {
        console.warn('[GatewayIpcBridge] Failed to close a rejected gateway candidate:', disconnectError);
      }
      throw error;
    }
  };

  // Connect to gateway
  gatewayTransport?.connect().catch((error: unknown) => {
    console.error('[GatewayIpcBridge] Failed to connect to gateway:', error);
  });

  // Generic renderer-to-gateway JSON-RPC uses events so response IDs remain intact.
  const handleGatewayCall = (
    _event: Electron.IpcMainEvent,
    request: { id?: string; method?: string; params?: unknown },
  ): void => {
    const requestId = String(request?.id ?? '');
    const method = String(request?.method ?? '').trim();
    if (!requestId || !method) {
      sendToRenderer(GATEWAY_IPC_CHANNELS.RESPONSE, {
        id: requestId,
        error: { code: -32600, message: 'gateway:call requires an id and a method.' },
      });
      return;
    }

    void (async () => {
      try {
        if (!gatewayTransport) throw new Error('Gateway transport not initialized');
        const result = await gatewayTransport.call(method, request?.params ?? {});
        profileBackendManager.touchProfile(activeConnection);
        sendToRenderer(GATEWAY_IPC_CHANNELS.RESPONSE, { id: requestId, result });
      } catch (error: unknown) {
        sendToRenderer(GATEWAY_IPC_CHANNELS.RESPONSE, {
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
    void gatewayTransport?.notify(method, request?.params ?? {}).then(() => {
      profileBackendManager.touchProfile(activeConnection);
    }).catch((error: unknown) => {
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

  ipcMain.handle(GATEWAY_IPC_CHANNELS.CALL, async (_: IpcMainInvokeEvent, request: GatewayRpcRequest) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    if (!request || typeof request.method !== 'string' || !request.method.trim()) {
      throw new Error('Invalid gateway RPC request');
    }
    profileBackendManager.touchProfile(activeConnection);
    return dispatchGatewayRpc(gatewayClient, request);
  });
  ipcMain.on(GATEWAY_IPC_CHANNELS.CALL, handleGatewayCall);
  ipcMain.on(GATEWAY_IPC_CHANNELS.NOTIFY, handleGatewayNotify);
  ipcMain.on(GATEWAY_IPC_CHANNELS.SERVER_RESPONSE, handleGatewayServerResponse);

  ipcMain.handle(GATEWAY_IPC_CHANNELS.REALTIME_TICKET, async () => ({
    ticket: await issueGatewayRealtimeTicket(activeConnection),
  }));

  // Connection handlers
  ipcMain.handle(GATEWAY_IPC_CHANNELS.CONNECT, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.connect();
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.DISCONNECT, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.disconnect();
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.GET_STATE, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.state;
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.GET_CONNECTION_METADATA, async () => {
    return gatewayConnectionMetadata;
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.WAIT_UNTIL_READY, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.waitUntilReady();
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.GET_CAPABILITIES, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getCapabilities();
  });

  // Session handlers
  ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_CREATE, async (_: IpcMainInvokeEvent, params: SessionCreateParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.createSession(params);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_LIST, async (_: IpcMainInvokeEvent, params?: SessionListParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.listSessions(params);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_HISTORY, async (_: IpcMainInvokeEvent, params: SessionHistoryParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getSessionHistory(params);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_SEND, async (_: IpcMainInvokeEvent, params: SessionSendParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.sendMessage(params);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_CLOSE, async (_: IpcMainInvokeEvent, sessionId: string) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.closeSession(sessionId as SessionId);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_DELETE, async (_: IpcMainInvokeEvent, sessionId: string) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.deleteSession(sessionId as SessionId);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.SESSION_REWIND, async (_: IpcMainInvokeEvent, params: SessionRewindParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.rewindSession(params);
  });

  // Agent handlers
  ipcMain.handle(GATEWAY_IPC_CHANNELS.AGENTS_LIST, async (_: IpcMainInvokeEvent, params?: AgentListParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.listAgents(params);
  });

  // Group handlers
  ipcMain.handle(GATEWAY_IPC_CHANNELS.GROUP_CREATE, async (_: IpcMainInvokeEvent, params: GroupCreateParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.createGroup(params);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.GROUP_LIST, async (_: IpcMainInvokeEvent, params?: GroupListParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.listGroups(params);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.GROUP_UPDATE, async (_: IpcMainInvokeEvent, params: GroupUpdateParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.updateGroup(params);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.GROUP_SET_LEADER, async (_: IpcMainInvokeEvent, params: GroupSetLeaderParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.setGroupLeader(params);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.GROUP_DELETE, async (_: IpcMainInvokeEvent, params: GroupDeleteParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    await gatewayClient.deleteGroup(params);
  });

  // MCP handlers
  ipcMain.handle(GATEWAY_IPC_CHANNELS.MCP_CATALOG, async (_: IpcMainInvokeEvent, params?: McpCatalogParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getMcpCatalog(params);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.MCP_ADD_SERVER, async (_: IpcMainInvokeEvent, params: McpServersAddParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.addMcpServer(params);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.MCP_TEST_SERVER, async (_: IpcMainInvokeEvent, params: McpServersTestParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.testMcpServer(params);
  });

  // Approval handlers
  ipcMain.handle(GATEWAY_IPC_CHANNELS.APPROVAL_PENDING, async (_: IpcMainInvokeEvent, params?: ApprovalListParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.listApprovals(params);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.APPROVAL_RESPOND, async (_: IpcMainInvokeEvent, params: ApprovalResolveParams) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.resolveApproval(params);
  });

  // Spend/Cost Approval handlers
  ipcMain.handle(GATEWAY_IPC_CHANNELS.SPEND_APPROVE, async (_: IpcMainInvokeEvent, request: SpendApprovalRequest) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.requestSpendApproval(request);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.SPEND_STATUS, async (_: IpcMainInvokeEvent, requestId: string) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getSpendApprovalStatus(requestId);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.COST_CAP_GET, async () => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.getCostCapLimits();
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.COST_CAP_SET, async (_: IpcMainInvokeEvent, limits: Partial<McpCostCapLimits>) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.setCostCapLimits(limits);
  });

  ipcMain.handle(GATEWAY_IPC_CHANNELS.COST_ESTIMATE, async (_: IpcMainInvokeEvent, serverId: string, toolName: string, args: Record<string, unknown>) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    return gatewayClient.estimateToolCost(serverId, toolName, args);
  });

  ipcMain.handle(IPC_CHANNELS.GATEWAY_LIST_ENDPOINTS, (): readonly GatewayEndpointDescriptor[] => {
    return registeredEndpoints;
  });

  ipcMain.handle(
    IPC_CHANNELS.GATEWAY_SWITCH_ENDPOINT,
    async (_: IpcMainInvokeEvent, req: GatewaySwitchRequest): Promise<GatewaySwitchResult> => {
      const targetUrl = typeof req?.url === 'string' ? req.url.trim() : '';
      if (!targetUrl.startsWith('ws://') && !targetUrl.startsWith('wss://')) {
        return {
          ok: false,
          errorCode: 'gateway.invalid_endpoint',
          status: currentConnectionStatus(),
        };
      }

      const resolvedPort = req.port ?? (() => {
        try {
          const u = new URL(targetUrl);
          return u.port ? Number(u.port) : 0;
        } catch {
          return 0;
        }
      })();

      try {
        const nextConnection: DesktopGatewayProfile = { ...activeConnection, url: targetUrl };
        const nextRegistry: DesktopProfileRegistry = {
          activeProfileId,
          profiles: profileRegistry.profiles.map((profile) =>
            profile.id === activeProfileId ? nextConnection : profile,
          ),
        };
        const ready = await activateConnection(nextConnection, nextRegistry);
        if (!registeredEndpoints.some((e) => e.url === targetUrl)) {
          registeredEndpoints.push({
            id: `endpoint-${registeredEndpoints.length + 1}`,
            label: targetUrl,
            url: targetUrl,
            port: resolvedPort,
          });
        }
        return {
          ok: true,
          status: {
            ...currentConnectionStatus(ready),
            activePort: resolvedPort,
          },
        };
      } catch (err) {
        console.error('[GatewayIpcBridge] Failed to switch gateway endpoint:', err);
        const status = currentConnectionStatus();
        return {
          ok: false,
          rolledBack: status.connected,
          errorCode: 'gateway.switch_failed',
          status,
        };
      }
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.GATEWAY_PROBE_ENDPOINT,
    async (_: IpcMainInvokeEvent, req: { url?: string }): Promise<GatewayEndpointProbeResult> => {
      const targetUrl = typeof req?.url === 'string' ? req.url.trim() : '';
      if (!targetUrl.startsWith('ws://') && !targetUrl.startsWith('wss://')) {
        return { ok: false, url: targetUrl, errorCode: 'gateway.invalid_endpoint' };
      }
      const startedAt = Date.now();
      let rejectProbe: ((err: Error) => void) | null = null;
      const probeTransport = new WsTransport({
        clientId: `zavorth-probe-${startedAt}`,
        url: targetUrl,
        connectTimeout: 1200,
        reconnect: { maxAttempts: 1, baseDelay: 5000, maxDelay: 5000, jitter: 0 },
        onStateChange: (state) => {
          if (rejectProbe && (state === 'reconnecting' || state === 'failed')) {
            rejectProbe(new Error('Probe socket failed'));
          }
        },
      });
      let probeTimer: ReturnType<typeof setTimeout> | null = null;
      try {
        await Promise.race([
          probeTransport.connect(),
          new Promise<never>((_, reject) => {
            rejectProbe = reject;
            probeTimer = setTimeout(() => reject(new Error('Probe timed out')), 1200);
            if (typeof (probeTimer as { unref?: () => void }).unref === 'function') {
              probeTimer.unref();
            }
          }),
        ]);
        if (probeTimer) clearTimeout(probeTimer);
        const latencyMs = Math.max(1, Date.now() - startedAt);
        await probeTransport.disconnect();
        return { ok: true, url: targetUrl, latencyMs };
      } catch {
        if (probeTimer) clearTimeout(probeTimer);
        await probeTransport.disconnect().catch((disconnectError: unknown) => {
          console.warn('[GatewayIpcBridge] Failed to close a rejected endpoint probe:', disconnectError);
        });
        return { ok: false, url: targetUrl, errorCode: 'gateway.probe_failed' };
      }
    },
  );

  ipcMain.handle(IPC_CHANNELS.PROFILE_LIST, (): readonly ProfileDescriptor[] => {
    return registeredProfiles;
  });

  ipcMain.handle(
    IPC_CHANNELS.PROFILE_UPSERT,
    (_: IpcMainInvokeEvent, req: ProfileUpsertRequest): { readonly ok: boolean; readonly errorCode?: string; readonly profiles?: readonly ProfileDescriptor[]; readonly endpoints?: readonly GatewayEndpointDescriptor[] } => {
      const id = typeof req?.id === 'string' ? req.id.trim() : '';
      const label = typeof req?.label === 'string' ? req.label.trim() : '';
      const url = typeof req?.url === 'string' ? req.url.trim() : '';
      if (!id || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(id) || !label) {
        return { ok: false, errorCode: 'profile.invalid' };
      }
      if (!url.startsWith('ws://') && !url.startsWith('wss://')) {
        return { ok: false, errorCode: 'gateway.invalid_endpoint' };
      }
      let port = 0;
      try {
        const parsed = new URL(url);
        port = parsed.port ? Number(parsed.port) : 0;
      } catch {
        return { ok: false, errorCode: 'gateway.invalid_endpoint' };
      }
      const existing = profileRegistry.profiles.find((p) => p.id === id);
      const nextKind = req.kind ?? existing?.kind;
      const nextManagedLocal =
        typeof req.managedLocal === 'boolean' ? req.managedLocal : existing?.managedLocal;
      const nextProfile: DesktopGatewayProfile = {
        ...(existing ?? {}),
        id,
        label,
        url,
        ...(nextKind ? { kind: nextKind } : {}),
        ...(nextManagedLocal ? { managedLocal: true } : {}),
      };
      const nextProfiles = existing
        ? profileRegistry.profiles.map((p) => (p.id === id ? nextProfile : p))
        : [...profileRegistry.profiles, nextProfile];
      const nextRegistry: DesktopProfileRegistry = {
        activeProfileId,
        profiles: nextProfiles,
      };
      try {
        saveDesktopProfileRegistry(nextRegistry);
      } catch {
        return { ok: false, errorCode: 'profile.persist_failed' };
      }
      profileRegistry = nextRegistry;
      profileBackendManager.syncRemoteProfiles([nextProfile]);
      const descriptor: ProfileDescriptor = {
        id,
        label,
        url,
        ...(nextKind ? { kind: nextKind } : {}),
        ...(nextManagedLocal ? { managedLocal: true } : {}),
        isDefault: nextProfile.isDefault,
      };
      const idx = registeredProfiles.findIndex((p) => p.id === id);
      if (idx >= 0) registeredProfiles[idx] = descriptor;
      else registeredProfiles.push(descriptor);

      const endpointDescriptor: GatewayEndpointDescriptor = {
        id: `profile-${id}`,
        label,
        url,
        port,
        kind: nextKind ?? (url.includes('127.0.0.1') || url.includes('localhost') ? 'local' : 'remote'),
        isDefault: nextProfile.isDefault,
      };
      const epIdx = registeredEndpoints.findIndex((e) => e.id === endpointDescriptor.id || e.url === url);
      if (epIdx >= 0) registeredEndpoints[epIdx] = endpointDescriptor;
      else registeredEndpoints.push(endpointDescriptor);

      return { ok: true, profiles: registeredProfiles, endpoints: registeredEndpoints };
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.PROFILE_ENSURE_BACKEND,
    async (
      _: IpcMainInvokeEvent,
      payload: ProfileEnsureBackendRequest,
    ): Promise<ProfileEnsureBackendResult> => {
      const targetId = typeof payload?.profileId === 'string' ? payload.profileId.trim() : '';
      if (!targetId) {
        return { ok: false, profileId: '', errorCode: 'profile.invalid' };
      }
      const profile = profileRegistry.profiles.find((p) => p.id === targetId);
      if (!profile) {
        return { ok: false, profileId: targetId, errorCode: 'profile.not_found' };
      }
      const ensured = await profileBackendManager.ensureBackend(profile, {
        priority: payload.priority === 'background' ? 'background' : 'foreground',
        timeoutMs: payload.timeoutMs,
      });
      if (ensured.ok && ensured.url && ensured.url !== profile.url) {
        const updatedProfile: DesktopGatewayProfile = { ...profile, url: ensured.url };
        profileRegistry = {
          activeProfileId,
          profiles: profileRegistry.profiles.map((p) => (p.id === targetId ? updatedProfile : p)),
        };
        const regIdx = registeredProfiles.findIndex((p) => p.id === targetId);
        if (regIdx >= 0) {
          registeredProfiles[regIdx] = { ...registeredProfiles[regIdx], url: ensured.url };
        }
      }
      return ensured;
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.PROFILE_TOUCH,
    (_: IpcMainInvokeEvent, payload?: { readonly scope?: string }): { readonly touched: number } => {
      const scope = typeof payload?.scope === 'string' && payload.scope.trim()
        ? payload.scope.trim()
        : activeConnection.id;
      const touched = backendPool.touch(scope) || profileBackendManager.touchProfile(activeConnection);
      return { touched };
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.PROFILE_STOP,
    async (_: IpcMainInvokeEvent, payload?: { readonly profileId?: string }): Promise<{ readonly ok: boolean }> => {
      const targetId = typeof payload?.profileId === 'string' ? payload.profileId.trim() : '';
      if (!targetId) {
        return { ok: false };
      }
      await profileBackendManager.stopProfile(targetId);
      return { ok: true };
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.PROFILE_SWITCH,
    async (_: IpcMainInvokeEvent, payload: { profileId?: string }): Promise<ProfileSwitchResult> => {
      const nextId = typeof payload?.profileId === 'string' ? payload.profileId.trim() : '';
      if (!nextId) {
        return { ok: false, profileId: activeProfileId, errorCode: 'profile.invalid' };
      }
      const foundConnection = profileRegistry.profiles.find((profile) => profile.id === nextId);
      if (!foundConnection) {
        return { ok: false, profileId: activeProfileId, errorCode: 'profile.not_found' };
      }
      let nextConnection = foundConnection;
      if (nextConnection.managedLocal || (nextConnection.kind && nextConnection.kind !== 'local')) {
        const ensured = await profileBackendManager.ensureBackend(nextConnection, {
          priority: 'foreground',
        });
        if (!ensured.ok) {
          const status = currentConnectionStatus();
          return {
            ok: false,
            profileId: activeProfileId,
            rolledBack: status.connected,
            errorCode: ensured.errorCode ?? 'profile.backend_unavailable',
            status,
          };
        }
        if (ensured.url && ensured.url !== nextConnection.url) {
          nextConnection = { ...nextConnection, url: ensured.url };
        }
      }
      if (nextId === activeProfileId && gatewayClient?.state === 'connected' && nextConnection.url === activeUrl) {
        profileBackendManager.touchProfile(nextConnection);
        return { ok: true, profileId: activeProfileId, status: currentConnectionStatus() };
      }
      try {
        const ready = await activateConnection(nextConnection, {
          activeProfileId: nextId,
          profiles: profileRegistry.profiles.map((p) => (p.id === nextId ? nextConnection : p)),
        });
        profileBackendManager.touchProfile(nextConnection);
        return {
          ok: true,
          profileId: activeProfileId,
          status: currentConnectionStatus(ready),
        };
      } catch (error) {
        console.error('[GatewayIpcBridge] Failed to switch profile:', error);
        const status = currentConnectionStatus();
        return {
          ok: false,
          profileId: activeProfileId,
          rolledBack: status.connected,
          errorCode: 'profile.switch_failed',
          status,
        };
      }
    },
  );

  // Cleanup function
  return () => {
    connectionMutationSequence += 1;
    for (const pending of pendingServerRequests.values()) {
      clearTimeout(pending.timer);
      pending.resolve({ handled: false, reason: 'The desktop closed the connection.' });
    }
    pendingServerRequests.clear();
    activeGatewayConnection = null;
    ipcMain.removeListener(GATEWAY_IPC_CHANNELS.CALL, handleGatewayCall);
    ipcMain.removeListener(GATEWAY_IPC_CHANNELS.NOTIFY, handleGatewayNotify);
    ipcMain.removeListener(GATEWAY_IPC_CHANNELS.SERVER_RESPONSE, handleGatewayServerResponse);
    ipcMain.removeHandler(IPC_CHANNELS.GATEWAY_LIST_ENDPOINTS);
    ipcMain.removeHandler(IPC_CHANNELS.GATEWAY_SWITCH_ENDPOINT);
    ipcMain.removeHandler(IPC_CHANNELS.GATEWAY_PROBE_ENDPOINT);
    ipcMain.removeHandler(IPC_CHANNELS.PROFILE_LIST);
    ipcMain.removeHandler(IPC_CHANNELS.PROFILE_UPSERT);
    ipcMain.removeHandler(IPC_CHANNELS.PROFILE_ENSURE_BACKEND);
    ipcMain.removeHandler(IPC_CHANNELS.PROFILE_TOUCH);
    ipcMain.removeHandler(IPC_CHANNELS.PROFILE_STOP);
    ipcMain.removeHandler(IPC_CHANNELS.PROFILE_SWITCH);
    for (const channel of Object.values(GATEWAY_IPC_CHANNELS)) {
      ipcMain.removeHandler(channel);
    }
    if (gatewayClient) {
      gatewayClient.disconnect();
      gatewayClient = null;
    }
    if (gatewayTransport) {
      gatewayTransport.disconnect();
      gatewayTransport = null;
    }
    gatewayConnectionMetadata = null;
    if (ownsBackendPool) {
      void profileBackendManager.dispose();
    }
    isInitialized = false;
  };
}

export function getGatewayClient(): GatewayClient | null {
  return gatewayClient;
}

export function getGatewayConnectionMetadata(): GatewayConnectionMetadata | null {
  return gatewayConnectionMetadata;
}

export function isGatewayIpcBridgeInitialized(): boolean {
  return isInitialized;
}

let activeGatewayConnection: DesktopGatewayProfile | null = null;

export function getActiveGatewayConnection(): DesktopGatewayProfile | null {
  return activeGatewayConnection;
}
