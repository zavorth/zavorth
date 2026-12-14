import {
  app,
  ipcMain,
  IpcMainEvent,
  IpcMainInvokeEvent,
  BrowserWindow,
  powerMonitor,
  safeStorage,
  session,
  shell,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  DESKTOP_DEVICE_IDENTITY_FILE,
  gatewayHttpBaseUrl,
  normalizeRemoteHeaders,
  normalizeSshConfig,
  resolveGatewayConnectionProfile,
} from './ConnectionProfile.js';
import {
  RemoteLivenessTracker,
  attachPowerResumeRemoteRevalidation,
  revalidateSuspectPooledRemoteBackends,
  type PooledRemoteEntry,
} from './RemoteLiveness.js';
import { setActiveGatewayProfile } from '../../services/WslPathBridgeService.js';
import { PreviewReachRegistry } from '../PreviewReach.js';
import {
  loadNativeTokenSet,
  persistNativeTokenSet,
  type NativeTokenStoreIo,
} from './NativeTokenStore.js';
import {
  createNativeAccessTokenCoordinator,
  type INativeAccessTokenCoordinator,
} from './NativeAccessToken.js';
import {
  nativeRefreshUrl,
  parseTokenResponse,
  resolveLoginStrategy,
  tokenNeedsRefresh,
} from './NativeOAuth.js';
import { resolveJsonBody as resolveNativeJsonBody } from './NativeAuthDecisions.js';
import { runNativeLogin } from './NativeOauthLogin.js';
import { mintGatewayWsTicket } from './OauthRestRequest.js';
import { resolveRemoteOauthTicket } from './RemoteOauthTicket.js';
import { ReauthLatch } from './ReauthLatch.js';
import { isGatewayAuthRejection, normalizeRemoteBaseUrl } from './ConnectionProfile.js';
import { routeIdentityForProfile } from './ConnectionRouteIdentity.js';
import {
  attachRemoteRequestHeaderListener,
  collectRemoteHeaderSources,
  resolveRemoteRequestHeaders,
} from './RemoteWsHeaders.js';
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
} from '../../../src/core/contracts/IpcContracts.js';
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
  CALL: 'gateway:call',
  NOTIFY: 'gateway:notify',
  REALTIME_TICKET: 'gateway:realtime-ticket',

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
  RESPONSE: 'gateway:response',
  SERVER_REQUEST: 'gateway:server-request',
  SERVER_RESPONSE: 'gateway:server-response',
  STATE_CHANGE: 'gateway:state-change',
} as const;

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

/**
 * Serializes a gateway failure for the renderer transport.
 *
 * The renderer needs the code, not only the message: the surface uses it to
 * explain the failure in the operator's language.
 */
function serializeGatewayError(error: unknown): { code: string; message: string } {
  if (error && typeof error === 'object') {
    const record = error as { code?: unknown; message?: unknown };
    const code =
      typeof record.code === 'string' || typeof record.code === 'number'
        ? String(record.code)
        : 'gateway-call-failed';
    const message =
      typeof record.message === 'string' && record.message.trim()
        ? record.message
        : 'Gateway call failed';
    return { code, message };
  }
  return { code: 'gateway-call-failed', message: String(error ?? 'Gateway call failed') };
}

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

  const ownsBackendPool = !options?.backendPool;
  const backendPool =
    options?.backendPool ??
    createBackendPoolManager<ManagedPoolProcess>({
      stopChild: stopManagedPoolProcess,
      waitForExit: waitForManagedPoolProcessExit,
    });
  const profileBackendManager = new ProfileBackendManager(backendPool, options?.profileLauncher);
  // Loopback preview forwards are scoped to the active connection: a
  // profile switch drops every lease (closed below on switch + cleanup).
  const previewReachRegistry = new PreviewReachRegistry();

  // Native OAuth token persistence (safeStorage-encrypted, per gateway) and
  // the single-flight refresh coordinator built on top of it.
  const nativeTokenStorePath = path.join(app.getPath('userData'), 'native-oauth-tokens.json');
  const nativeTokenIo: NativeTokenStoreIo = {
    encrypt: (plaintext) =>
      safeStorage.isEncryptionAvailable()
        ? { encoding: 'safeStorage', value: safeStorage.encryptString(plaintext).toString('base64') }
        : null,
    decrypt: (secret) => {
      try {
        const value = (secret as { value?: unknown })?.value;
        return typeof value === 'string' && value
          ? safeStorage.decryptString(Buffer.from(value, 'base64'))
          : '';
      } catch {
        return '';
      }
    },
    readStoreText: () => fs.readFileSync(nativeTokenStorePath, 'utf8'),
    writeStoreText: (text) => {
      fs.mkdirSync(path.dirname(nativeTokenStorePath), { recursive: true });
      fs.writeFileSync(nativeTokenStorePath, text, { encoding: 'utf8', mode: 0o600 });
    },
    rememberLog: (message) => console.warn(message),
  };
  const normalizeNativeBaseUrl = (rawBaseUrl: string): string =>
    normalizeRemoteBaseUrl(gatewayHttpBaseUrl({ url: rawBaseUrl }));
  const nativeTokenCoordinator: INativeAccessTokenCoordinator = createNativeAccessTokenCoordinator({
    loadTokens: (baseUrl) => loadNativeTokenSet(baseUrl, nativeTokenIo),
    storeTokens: (baseUrl, tokens) => persistNativeTokenSet(baseUrl, tokens, nativeTokenIo),
    clearTokens: (baseUrl) => persistNativeTokenSet(baseUrl, null, nativeTokenIo),
    normalizeBaseUrl: normalizeNativeBaseUrl,
    tokenNeedsRefresh,
    isRefreshAuthRejection: (error) => isGatewayAuthRejection(error),
    refreshTokens: async (baseUrl, tokens) => {
      const response = await fetch(nativeRefreshUrl(baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(resolveNativeJsonBody({ refresh_token: tokens.refreshToken })),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        throw Object.assign(new Error(`${response.status}: ${await response.text()}`), {
          statusCode: response.status,
        });
      }
      return parseTokenResponse((await response.json()) as unknown);
    },
  });
  const reauthLatch = new ReauthLatch();

  const fetchJsonWithBearer = async (
    url: string,
    _token: string | null,
    options: Record<string, unknown>,
  ): Promise<unknown> => {
    const bearer = typeof options.bearer === 'string' ? options.bearer : null;
    const headers = {
      ...((options.headers as Record<string, string> | undefined) ?? {}),
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    };
    const response = await fetch(url, {
      method: typeof options.method === 'string' ? options.method : 'POST',
      headers,
      signal: AbortSignal.timeout(typeof options.timeoutMs === 'number' ? options.timeoutMs : 8_000),
    });
    if (!response.ok) {
      throw Object.assign(new Error(`${response.status}: ${await response.text()}`), {
        statusCode: response.status,
      });
    }
    return (await response.json()) as unknown;
  };

  const issueRealtimeTicket = async (profile: DesktopGatewayProfile): Promise<string | null> => {
    if (profile.authMode !== 'oauth') {
      return issueGatewayRealtimeTicket(profile);
    }
    const httpBase = gatewayHttpBaseUrl(profile);
    return resolveRemoteOauthTicket(httpBase, profile.headers ? normalizeRemoteHeaders(profile.headers) : {}, {
      hasNativeSession: (baseUrl) => loadNativeTokenSet(normalizeNativeBaseUrl(baseUrl), nativeTokenIo) !== null,
      mintGatewayWsTicket: (baseUrl, headers) =>
        mintGatewayWsTicket(
          baseUrl,
          {
            ensureNativeAccessToken: (url, ensureOptions) => nativeTokenCoordinator.ensure(url, ensureOptions),
            fetchJson: fetchJsonWithBearer,
            fetchJsonViaOauthSession: (url, fetchOptions) => fetchJsonWithBearer(url, null, fetchOptions),
          },
          headers,
        ),
    });
  };

  // Create WebSocket transport to gateway.
  // The control WebSocket lives on the Gateway host (default port 18789), not
  // on the AI gateway web app — the environment, then the stored connection
  // file, then the default decide which one this desktop talks to.
  const connectionProfile = resolveGatewayConnectionProfile();
  let profileRegistry: DesktopProfileRegistry = loadDesktopProfileRegistry(connectionProfile);
  let activeConnection = profileRegistry.profiles.find(
    (profile) => profile.id === profileRegistry.activeProfileId,
  ) ?? profileRegistry.profiles[0];
  activeGatewayConnection = activeConnection;
  let activeUrl = activeConnection.url;
  let activeProfileId = activeConnection.id;
  let serverRequestSequence = 0;
  let connectionMutationSequence = 0;
  const pendingServerRequests = new Map<string, {
    resolve: (value: unknown) => void;
    reject: (error: Error) => void;
  }>();

  ipcMain.handle(GATEWAY_IPC_CHANNELS.SERVER_RESPONSE, (_event, response: {
    requestId: string;
    result?: unknown;
    error?: { message?: string };
  }) => {
    const pending = pendingServerRequests.get(response.requestId);
    if (!pending) throw new Error('Unknown or expired gateway server request');
    pendingServerRequests.delete(response.requestId);
    if (response.error) pending.reject(new Error(response.error.message || 'Renderer rejected the request'));
    else pending.resolve(response.result);
    return { ok: true };
  });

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
    const extraHeaders = profile.headers ? normalizeRemoteHeaders(profile.headers) : {};
    const transport = new WsTransport({
      clientId: `zavorth-main-${Date.now()}`,
      url: profile.url,
      ...(typeof options?.connectTimeoutMs === 'number' ? { connectTimeout: options.connectTimeoutMs } : {}),
      ...(profile.token ? { token: profile.token } : {}),
      ...(Object.keys(extraHeaders).length > 0 ? { extraHeaders } : {}),
      onStateChange: (state: ConnectionState) => {
        options?.onState?.(state);
        if (state === 'connected') {
          profileBackendManager.touchProfile(profile);
        }
        if (gatewayTransport === transport && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('gateway:state-change', { state });
        }
      },
      onEvent: (name: string, payload: unknown) => {
        profileBackendManager.touchProfile(profile);
        if (gatewayTransport === transport && mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('gateway:event', {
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
        serverRequestSequence += 1;
        const requestId = `main-server-request-${Date.now()}-${serverRequestSequence}`;
        return new Promise((resolve, reject) => {
          const timeout = setTimeout(() => {
            pendingServerRequests.delete(requestId);
            reject(new Error(`Renderer request timed out: ${method}`));
          }, 60_000);
          if (typeof (timeout as { unref?: () => void }).unref === 'function') {
            (timeout as { unref: () => void }).unref();
          }
          pendingServerRequests.set(requestId, {
            resolve: (value) => { clearTimeout(timeout); resolve(value); },
            reject: (error) => { clearTimeout(timeout); reject(error); },
          });
          mainWindow.webContents.send(GATEWAY_IPC_CHANNELS.SERVER_REQUEST, {
            requestId,
            method,
            params,
          });
        });
      },
    });
    return { transport, client: createGatewayClient(transport) };
  };

  const initial = buildTransport(activeConnection);
  gatewayTransport = initial.transport;
  gatewayClient = initial.client;

  // Access-proxy headers for Chromium-held requests (login windows, renderer
  // fetches) resolved from the live profile registry, longest base first.
  attachRemoteRequestHeaderListener(session?.defaultSession, (requestUrl) =>
    resolveRemoteRequestHeaders(requestUrl, {
      sources: collectRemoteHeaderSources({
        connections: profileRegistry.profiles.map((profile) => ({
          kind: profile.kind,
          url: profile.url,
          headers: profile.headers ? normalizeRemoteHeaders(profile.headers) : undefined,
        })),
      }),
    }),
  );

  // Post-sleep/network-restore sweep: pooled remote descriptors whose
  // tunnel died with the network fail one bounded probe, then retire and
  // rebuild eagerly instead of serving a dead endpoint until next click.
  const livenessTracker = new RemoteLivenessTracker();
  attachPowerResumeRemoteRevalidation({
    log: (message) => console.warn(`[GatewayIpcBridge] ${message}`),
    powerMonitor,
    revalidate: async () => {
      const status = backendPool.getStatus();
      const entries = new Map<string, PooledRemoteEntry>();
      for (const entry of status.entries) {
        if (entry.kind !== 'remote-descriptor') {
          continue;
        }
        const profile = entry.profileId
          ? profileRegistry.profiles.find((candidate) => candidate.id === entry.profileId)
          : undefined;
        const baseUrl = profile ? gatewayHttpBaseUrl(profile) : '';
        entries.set(entry.key, {
          remoteBaseUrl: baseUrl || null,
          connectionPromise: Promise.resolve({ baseUrl, mode: 'remote' }),
        });
      }

      await revalidateSuspectPooledRemoteBackends({
        entries,
        log: (message) => console.warn(`[GatewayIpcBridge] ${message}`),
        tracker: livenessTracker,
        probe: async (connection, path, { timeoutMs }) => {
          const profile = profileRegistry.profiles.find(
            (candidate) => gatewayHttpBaseUrl(candidate) === String(connection.baseUrl || '').replace(/\/+$/, ''),
          );
          const response = await fetch(`${String(connection.baseUrl || '').replace(/\/+$/, '')}${path}`, {
            ...(profile?.token ? { headers: { Authorization: `Bearer ${profile.token}` } } : {}),
            signal: AbortSignal.timeout(timeoutMs),
          });
          if (!response.ok) {
            throw new Error(`${response.status}: ${await response.text()}`);
          }
        },
        retire: async (poolKey) => {
          const profileId = poolKey.replace(/^conn:remote::/, '');
          await profileBackendManager.stopProfile(profileId);
        },
        rebuild: async (poolKey) => {
          const profileId = poolKey.replace(/^conn:remote::/, '');
          const profile = profileRegistry.profiles.find((candidate) => candidate.id === profileId);
          if (profile) {
            await profileBackendManager.ensureBackend(profile);
          }
        },
      });
    },
  });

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
      ...(ready?.capabilities?.protocolVersion
        ? { serverVersion: String(ready.capabilities.protocolVersion) }
        : {}),
    };
  };

  const rejectPendingServerRequests = (reason: string): void => {
    for (const pending of pendingServerRequests.values()) {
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
      setActiveGatewayProfile(nextConnection.id);
      reauthLatch.reset();
      void previewReachRegistry.closeAll();

      const previousClient = gatewayClient;
      gatewayTransport = candidate.transport;
      gatewayClient = candidate.client;
      activeConnection = nextConnection;
      activeGatewayConnection = nextConnection;
      gatewayConnectionMetadata = buildSafeConnectionMetadata(
        deviceIdentity,
        nextConnection.url,
        Boolean(nextConnection.token),
      );
      activeUrl = nextConnection.url;
      activeProfileId = nextConnection.id;
      profileRegistry = nextRegistry;
      rejectPendingServerRequests('The active gateway connection changed');
      try {
        await previousClient?.disconnect();
      } catch (error) {
        console.warn('[GatewayIpcBridge] Failed to close the previous gateway connection:', error);
      }
      return ready;
    } catch (error) {
      if (reauthLatch.trigger(error) && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('gateway:reauth-required', { profileId: nextConnection.id });
      }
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

  // Register IPC handlers
  ipcMain.handle(GATEWAY_IPC_CHANNELS.CALL, async (_: IpcMainInvokeEvent, request: GatewayRpcRequest) => {
    if (!gatewayClient) throw new Error('Gateway client not initialized');
    if (!request || typeof request.method !== 'string' || !request.method.trim()) {
      throw new Error('Invalid gateway RPC request');
    }
    profileBackendManager.touchProfile(activeConnection);
    try {
      return await dispatchGatewayRpc(gatewayClient, request);
    } catch (error: unknown) {
      // ipcRenderer.invoke only transports an Error's message across the
      // Electron boundary; a code attached to the thrown object is dropped.
      // Keep the canonical code in the message so diagnostics and acceptance
      // can still distinguish e.g. meeting_runtime_unavailable.
      const { code, message } = serializeGatewayError(error);
      throw new Error(`${code}: ${message}`);
    }
  });

  // The renderer transport sends JSON-RPC calls with ipcSend and waits for the
  // answer on gateway:response. Both halves are required: without this listener
  // every renderer gateway call hangs until the transport timeout.
  const handleGatewayCall = (event: IpcMainEvent, request: GatewayRpcRequest): void => {
    const respond = (message: unknown): void => {
      if (!event.sender.isDestroyed()) {
        event.sender.send(GATEWAY_IPC_CHANNELS.RESPONSE, message);
      }
    };
    const requestId =
      request && typeof request === 'object' ? request.id : undefined;
    if (!gatewayClient) {
      respond({
        id: requestId,
        error: { code: 'gateway-unavailable', message: 'Gateway client not initialized' },
      });
      return;
    }
    if (!request || typeof request.method !== 'string' || !request.method.trim()) {
      respond({
        id: requestId,
        error: { code: 'invalid-request', message: 'Invalid gateway RPC request' },
      });
      return;
    }
    profileBackendManager.touchProfile(activeConnection);
    void dispatchGatewayRpc(gatewayClient, request).then(
      (result) => respond({ id: requestId, result }),
      (error: unknown) => respond({ id: requestId, error: serializeGatewayError(error) }),
    );
  };
  ipcMain.on(GATEWAY_IPC_CHANNELS.CALL, handleGatewayCall);

  ipcMain.handle(GATEWAY_IPC_CHANNELS.REALTIME_TICKET, async () => ({
    ticket: await issueRealtimeTicket(activeConnection),
  }));

  // Connection handlers
  const deviceIdentity = resolveDesktopDeviceIdentitySafely();
  gatewayConnectionMetadata = buildSafeConnectionMetadata(
    deviceIdentity,
    activeConnection.url,
    Boolean(activeConnection.token),
  );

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
  if (typeof ipcMain.on === 'function') {
    ipcMain.on(GATEWAY_IPC_CHANNELS.NOTIFY, handleGatewayNotify);
  }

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
        const nextIdentity = routeIdentityForProfile(nextConnection);
        const activeIdentity = routeIdentityForProfile(activeConnection);
        if (nextIdentity !== null && nextIdentity === activeIdentity) {
          return { ok: true, status: currentConnectionStatus() };
        }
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
      const probeHeaders = normalizeRemoteHeaders((req as { headers?: unknown }).headers);
      let rejectProbe: ((err: Error) => void) | null = null;
      const probeTransport = new WsTransport({
        clientId: `zavorth-probe-${startedAt}`,
        url: targetUrl,
        connectTimeout: 10_000,
        ...(Object.keys(probeHeaders).length > 0 ? { extraHeaders: probeHeaders } : {}),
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
            probeTimer = setTimeout(() => reject(new Error('Probe timed out')), 10_000);
            if (typeof (probeTimer as { unref?: () => void }).unref === 'function') {
              probeTimer.unref();
            }
          }),
        ]);
        if (probeTimer) clearTimeout(probeTimer);
        // Ready grace: the upgrade opening is not the gateway answering the
        // hello; a gated gateway that closes right after open must not pass.
        await new Promise((resolveGrace) => setTimeout(resolveGrace, 750));
        if (probeTransport.state !== 'connected') {
          throw new Error('Probe socket did not stay connected');
        }
        const latencyMs = Math.max(1, Date.now() - startedAt);
        await probeTransport.disconnect();
        return { ok: true, url: targetUrl, latencyMs };
      } catch {
        if (probeTimer) clearTimeout(probeTimer);
        await probeTransport.disconnect().catch(() => {});
        return { ok: false, url: targetUrl, errorCode: 'gateway.probe_failed' };
      }
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.GATEWAY_NATIVE_OAUTH_LOGIN,
    async (
      _event: IpcMainInvokeEvent,
      payload: { readonly profileId?: string },
    ): Promise<{ ok: boolean; provider?: string; userId?: string; errorCode?: string; error?: string }> => {
      const profileId = typeof payload?.profileId === 'string' ? payload.profileId.trim() : '';
      const profile = profileRegistry.profiles.find((candidate) => candidate.id === profileId);

      if (!profile) {
        return { ok: false, errorCode: 'profile.not_found', error: 'Profile not found.' };
      }

      const httpBase = gatewayHttpBaseUrl(profile);
      let statusBody: unknown = null;

      try {
        const response = await fetch(`${httpBase}/api/status`, { signal: AbortSignal.timeout(10_000) });
        if (response.ok) {
          statusBody = (await response.json()) as unknown;
        }
      } catch (error) {
        return {
          ok: false,
          errorCode: 'auth.status_unreachable',
          error: error instanceof Error ? error.message : String(error),
        };
      }

      if (resolveLoginStrategy(statusBody, {}) !== 'native') {
        return {
          ok: false,
          errorCode: 'auth.native_unavailable',
          error: 'This gateway does not offer native sign-in. Use the embedded sign-in flow instead.',
        };
      }

      const checkpoint = nativeTokenCoordinator.beginLogin(httpBase);

      try {
        const tokens = await runNativeLogin(httpBase, {
          openExternal: (url) => shell.openExternal(url),
          postJson: async (url, body, options) => {
            const response = await fetch(url, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(resolveNativeJsonBody(body)),
              signal: AbortSignal.timeout(options?.timeoutMs ?? 15_000),
            });
            if (!response.ok) {
              throw Object.assign(new Error(`${response.status}: ${await response.text()}`), {
                statusCode: response.status,
              });
            }
            return (await response.json()) as unknown;
          },
          rememberLog: (message) => console.warn(message),
        });

        if (!checkpoint()) {
          return { ok: false, errorCode: 'auth.superseded', error: 'Sign-in was superseded by a newer attempt.' };
        }

        nativeTokenCoordinator.storeTokens(httpBase, tokens);
        reauthLatch.reset();
        return { ok: true, provider: tokens.provider, userId: tokens.userId };
      } catch (error) {
        return {
          ok: false,
          errorCode: 'auth.login_failed',
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.PREVIEW_REACH,
    async (
      _event: IpcMainInvokeEvent,
      payload: { readonly profileId?: string; readonly url?: string },
    ): Promise<{ ok: boolean; url?: string; errorCode?: string; error?: string }> => {
      const profileId = typeof payload?.profileId === 'string' ? payload.profileId.trim() : '';
      const url = typeof payload?.url === 'string' ? payload.url.trim() : '';

      if (!profileId || !url) {
        return { ok: false, errorCode: 'preview.invalid_request', error: 'A profile and a loopback URL are required.' };
      }

      const deps = profileBackendManager.getPreviewReachDeps(profileId);

      if (!deps) {
        return {
          ok: false,
          errorCode: 'preview.ssh_unavailable',
          error: 'Preview forwarding needs a connected SSH profile; this connection has no tunnel to borrow.',
        };
      }

      try {
        const forwarded = await previewReachRegistry.resolve(url, deps);
        return forwarded
          ? { ok: true, url: forwarded }
          : { ok: false, errorCode: 'preview.not_loopback', error: 'Only loopback dev-server URLs can be forwarded.' };
      } catch (error) {
        return {
          ok: false,
          errorCode: 'preview.forward_failed',
          error: error instanceof Error ? error.message : String(error),
        };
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
      const nextSsh = req.ssh ? normalizeSshConfig(req.ssh) : existing?.ssh;
      if (req.ssh && !nextSsh) {
        return { ok: false, errorCode: 'profile.invalid_ssh' };
      }
      const nextKind = req.kind ?? existing?.kind ?? (nextSsh ? 'ssh' : undefined);
      const nextManagedLocal =
        typeof req.managedLocal === 'boolean' ? req.managedLocal : existing?.managedLocal;
      const nextHeaders = req.headers ? normalizeRemoteHeaders(req.headers) : existing?.headers;
      const nextOrg = typeof req.org === 'string' && req.org.trim() ? req.org.trim() : existing?.org;
      const nextAuthMode =
        req.authMode === 'oauth' || req.authMode === 'token' ? req.authMode : existing?.authMode;
      const nextProfile: DesktopGatewayProfile = {
        ...(existing ?? {}),
        id,
        label,
        url,
        ...(nextKind ? { kind: nextKind } : {}),
        ...(nextManagedLocal ? { managedLocal: true } : {}),
        ...(nextSsh ? { ssh: nextSsh } : {}),
        ...(nextHeaders && Object.keys(nextHeaders).length > 0 ? { headers: nextHeaders } : {}),
        ...(nextOrg ? { org: nextOrg } : {}),
        ...(nextAuthMode ? { authMode: nextAuthMode } : {}),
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
      // SSH tunnel endpoints are ephemeral per-dial; never persist them.
      if (ensured.ok && ensured.url && ensured.url !== profile.url && profile.kind !== 'ssh') {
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
          // Keep the stored SSH profile pointing at its endpoint facts, not
          // at this dial's ephemeral tunnel port.
          profiles: profileRegistry.profiles.map((p) =>
            p.id === nextId ? (foundConnection.kind === 'ssh' ? foundConnection : nextConnection) : p,
          ),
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
    rejectPendingServerRequests('The gateway IPC bridge is shutting down');
    activeGatewayConnection = null;
    ipcMain.removeHandler(IPC_CHANNELS.GATEWAY_LIST_ENDPOINTS);
    ipcMain.removeHandler(IPC_CHANNELS.GATEWAY_SWITCH_ENDPOINT);
    ipcMain.removeHandler(IPC_CHANNELS.GATEWAY_PROBE_ENDPOINT);
    ipcMain.removeHandler(IPC_CHANNELS.GATEWAY_NATIVE_OAUTH_LOGIN);
    ipcMain.removeHandler(IPC_CHANNELS.PREVIEW_REACH);
    void previewReachRegistry.closeAll();
    ipcMain.removeHandler(IPC_CHANNELS.PROFILE_LIST);
    ipcMain.removeHandler(IPC_CHANNELS.PROFILE_UPSERT);
    ipcMain.removeHandler(IPC_CHANNELS.PROFILE_ENSURE_BACKEND);
    ipcMain.removeHandler(IPC_CHANNELS.PROFILE_TOUCH);
    ipcMain.removeHandler(IPC_CHANNELS.PROFILE_STOP);
    ipcMain.removeHandler(IPC_CHANNELS.PROFILE_SWITCH);
    for (const channel of Object.values(GATEWAY_IPC_CHANNELS)) {
      ipcMain.removeHandler(channel);
    }
    if (typeof ipcMain.removeListener === 'function') {
      ipcMain.removeListener(GATEWAY_IPC_CHANNELS.NOTIFY, handleGatewayNotify);
      ipcMain.removeListener(GATEWAY_IPC_CHANNELS.CALL, handleGatewayCall);
    }
    if (gatewayClient) {
      gatewayClient.disconnect();
      gatewayClient = null;
    }
    if (gatewayTransport) {
      gatewayTransport.disconnect();
      gatewayTransport = null;
    }
    if (ownsBackendPool) {
      void profileBackendManager.dispose();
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

let activeGatewayConnection: DesktopGatewayProfile | null = null;

export function getActiveGatewayConnection(): DesktopGatewayProfile | null {
  return activeGatewayConnection;
}