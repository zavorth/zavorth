// Gateway Initialization
// Bootstraps the gateway client and stores on app startup.

import type { ConnectionState, GatewayClient } from '@zavorth/gateway-client-core';
import type {
  ApprovalResult,
  ApprovalServerRequestParams,
  ClarifyRequestParams,
  ClarifyResult,
} from '@zavorth/gateway-client-core';
import {
  $composerQueueRoot,
  parkProfileQueuesOffline,
  resumeProfileQueuesOnReconnect,
} from '../composer/composerQueueStore.js';
import { reconcileBusySlicesOnReconnect } from '../session/sessionSliceStore.js';
import {
  disconnectRendererGatewayClient,
  initializeRendererGatewayClient,
} from './RendererGatewayClient.js';
import {
  botsStore,
  chatSessionIdStore,
  gatewaySessionsStore,
  loadApprovalsFromGateway,
  loadBotsFromGateway,
  loadGroupsFromGateway,
  loadSessionsFromGateway,
  setupChatEventHandlers,
  setupConnectionStatusHandlers,
  syncGatewayConnectionState,
} from './GatewayStores.js';
import {
  handleIncomingServerRequest,
  rejectServerRequest,
  respondToServerRequest,
  serverRequestsStore,
  type SupportedServerRequestMethod,
} from './serverRequestsStore.js';
import {
  registerSurfaceServerRequest,
  resolveSurfaceServerRequest,
} from '../surfaces/SurfaceServerRequests';
import {
  islandModeStore,
  islandViewPayloadStore,
  islandViewStore,
} from '../surfaces/FloatingSurfaceBus';
import { notifyApprovalRequired } from '../notifications/NativeNotificationsBus';
import { startNativeNotificationActivationHandling } from '../notifications/NativeNotificationActivation';

const REGISTERED_SERVER_REQUEST_METHODS: readonly SupportedServerRequestMethod[] = [
  'approval',
  'clarify',
  'sudo',
  'secret',
];

let isInitialized = false;
let chatEventCleanup: (() => void) | null = null;
let connectionEventCleanup: (() => void) | null = null;
let serverRequestCleanup: (() => void) | null = null;
let notificationActivationCleanup: (() => void) | null = null;

// ============================================================================
// Public API
// ============================================================================

export interface GatewayInitOptions {
  /** Called when gateway connection state changes */
  onConnectionChange?: (state: ConnectionState) => void;
  /** Called when bots are loaded */
  onBotsLoaded?: (bots: readonly unknown[]) => void;
  /** Called when sessions are loaded */
  onSessionsLoaded?: (sessions: readonly unknown[]) => void;
  /** Called on error */
  onError?: (error: Error) => void;
}

function collectQueueProfiles(): string[] {
  const root = $composerQueueRoot.get();
  const profiles = new Set<string>(['default']);
  for (const queue of Object.values(root.queuesByScope)) {
    if (queue.profileKey) {
      profiles.add(queue.profileKey);
    }
  }
  return Array.from(profiles);
}

function parkAllOfflineQueues(): void {
  for (const profile of collectQueueProfiles()) {
    parkProfileQueuesOffline(profile);
  }
}

function resumeAllReconnectedQueues(): void {
  for (const profile of collectQueueProfiles()) {
    resumeProfileQueuesOnReconnect(profile);
  }
}

function rejectAllPendingServerRequests(reason: string): void {
  for (const pending of serverRequestsStore.get()) {
    rejectServerRequest(pending.id, reason);
  }
}

// ============================================================================
// Server requests (approval / clarify / sudo / secret)
// ============================================================================

/**
 * A promise that never settles. It keeps a losing branch of a race alive
 * without inventing an answer for the gateway.
 */
const NEVER_SETTLED = new Promise<never>(() => {});

function serverRequestId(request: { readonly requestId: unknown }): string {
  return String(request.requestId).trim();
}

/**
 * Presents an approval request on the floating island and raises the native
 * notification. The returned promise settles when the operator answers from
 * the island or from the notification action.
 */
export function handleApprovalServerRequest(
  request: ApprovalServerRequestParams,
): Promise<ApprovalResult> {
  const requestId = serverRequestId(request);
  const pendingRequest = registerSurfaceServerRequest(requestId, 'approval');
  islandModeStore.set('expanded');
  islandViewPayloadStore.set({
    approvalId: request.approval.id,
    serverRequestId: requestId,
    sessionId: request.approval.sessionId,
    title: request.approval.title,
    detail: request.approval.description,
  });
  islandViewStore.set('approval');
  void notifyApprovalRequired(request, chatSessionIdStore.get() ?? '');
  return pendingRequest as Promise<ApprovalResult>;
}

/**
 * Presents a clarification request on the floating island.
 */
function handleClarifyServerRequest(
  request: ClarifyRequestParams,
): Promise<ClarifyResult> {
  const requestId = serverRequestId(request);
  const pendingRequest = registerSurfaceServerRequest(requestId, 'clarify');
  islandModeStore.set('expanded');
  islandViewPayloadStore.set({
    serverRequestId: requestId,
    detail: request.question,
    options: request.options,
  });
  islandViewStore.set(request.options?.length ? 'choose' : 'question');
  return pendingRequest as Promise<ClarifyResult>;
}

/**
 * An approval or clarification reaches the desktop through two registries: the
 * floating island (surface registry) and the in-app surfaces (server request
 * store). Both can answer the operator, so both stay registered and the first
 * answer is forwarded to the other registry — the gateway receives exactly one
 * response and neither registry keeps a dangling entry.
 */
function bridgeServerRequest(
  requestId: string,
  method: 'approval' | 'clarify',
  surfacePromise: Promise<unknown>,
  storePromise: Promise<unknown>,
): Promise<unknown> {
  const settleSurface = surfacePromise.then((result) => {
    respondToServerRequest(requestId, result);
    return result;
  });
  const settleStore = storePromise.then((result) => {
    resolveSurfaceServerRequest(requestId, method, result as never);
    return result;
  });

  return Promise.race([settleSurface, settleStore]);
}

function handleApprovalRequest(request: ApprovalServerRequestParams): Promise<unknown> {
  const requestId = serverRequestId(request);
  const storePromise = handleIncomingServerRequest('approval', request);
  const surfacePromise = handleApprovalServerRequest(request).catch((error: unknown) => {
    console.warn('[GatewayInit] Approval surface already registered; the in-app surface owns it:', error);
    return NEVER_SETTLED;
  });
  return bridgeServerRequest(requestId, 'approval', surfacePromise, storePromise);
}

function handleClarifyRequest(request: ClarifyRequestParams): Promise<unknown> {
  const requestId = serverRequestId(request);
  const storePromise = handleIncomingServerRequest('clarify', request);
  const surfacePromise = handleClarifyServerRequest(request).catch((error: unknown) => {
    console.warn('[GatewayInit] Clarify surface already registered; the in-app surface owns it:', error);
    return NEVER_SETTLED;
  });
  return bridgeServerRequest(requestId, 'clarify', surfacePromise, storePromise);
}

/**
 * Dispatches an incoming server request to the surfaces that can answer it.
 * `sudo` and `secret` have no floating island of their own, so they are
 * answered from the in-app surfaces alone.
 */
function handleDesktopServerRequest(method: string, params: unknown): Promise<unknown> {
  switch (method) {
    case 'approval':
      return handleApprovalRequest(params as ApprovalServerRequestParams);
    case 'clarify':
      return handleClarifyRequest(params as ClarifyRequestParams);
    default:
      return handleIncomingServerRequest(method, params);
  }
}

/**
 * Registers server-initiated request handlers (`approval`, `clarify`, `sudo`,
 * `secret`) on a GatewayClient and returns a single cleanup unsubscribe handle.
 */
export function registerGatewayServerRequestHandlers(client: GatewayClient): () => void {
  const unsubscribers = REGISTERED_SERVER_REQUEST_METHODS.map((method) =>
    client.onServerRequest(method, (params) => handleDesktopServerRequest(method, params)),
  );
  return () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}

export async function initializeGateway(options: GatewayInitOptions = {}): Promise<void> {
  if (isInitialized) {
    console.warn('[GatewayInit] Already initialized');
    return;
  }

  try {
    notificationActivationCleanup = startNativeNotificationActivationHandling();

    // Loads retry whenever the socket (re)connects: a slow host can finish
    // booting the first load burst inside a reconnect window, and losing that
    // window used to leave every store permanently empty.
    let dataLoaded = false;

    const loadHarnessData = async (): Promise<void> => {
      try {
        await Promise.all([
          loadBotsFromGateway(),
          loadSessionsFromGateway(),
          loadGroupsFromGateway(),
          loadApprovalsFromGateway(),
        ]);

        const liveSessions = gatewaySessionsStore.get();
        const runningIds = new Set(
          liveSessions.filter((s) => s.status === 'active').map((s) => s.id),
        );
        reconcileBusySlicesOnReconnect(runningIds);

        options.onBotsLoaded?.(botsStore.get());
        options.onSessionsLoaded?.(liveSessions);
        dataLoaded = true;
      } catch (error: unknown) {
        console.error('[GatewayInit] Harness data load failed:', error);
      }
    };

    const client = await initializeRendererGatewayClient({
      onStateChange: (state) => {
        options.onConnectionChange?.(state);
        syncGatewayConnectionState(state);

        if (state === 'connected') {
          resumeAllReconnectedQueues();
          if (!dataLoaded) {
            void loadHarnessData();
          }
          return;
        }

        if (state === 'disconnected' || state === 'failed' || state === 'reconnecting') {
          parkAllOfflineQueues();
        }
      },
      onServerRequest: (method, params) => handleDesktopServerRequest(method, params),
    });

    serverRequestCleanup = registerGatewayServerRequestHandlers(client);

    await client.waitUntilReady();
    syncGatewayConnectionState(client.state);

    await loadHarnessData();

    chatEventCleanup = setupChatEventHandlers();
    connectionEventCleanup = setupConnectionStatusHandlers();

    isInitialized = true;
    console.log('[GatewayInit] Gateway initialized successfully');
  } catch (error) {
    notificationActivationCleanup?.();
    notificationActivationCleanup = null;
    const err = error instanceof Error ? error : new Error(String(error));
    console.error('[GatewayInit] Failed to initialize gateway:', err);
    options.onError?.(err);
    throw err;
  }
}

export async function shutdownGateway(): Promise<void> {
  if (!isInitialized) return;

  try {
    if (serverRequestCleanup) {
      serverRequestCleanup();
      serverRequestCleanup = null;
    }
    if (chatEventCleanup) {
      chatEventCleanup();
      chatEventCleanup = null;
    }
    if (connectionEventCleanup) {
      connectionEventCleanup();
      connectionEventCleanup = null;
    }
    notificationActivationCleanup?.();
    notificationActivationCleanup = null;

    rejectAllPendingServerRequests('Gateway shutdown');
    parkAllOfflineQueues();
    await disconnectRendererGatewayClient();
    syncGatewayConnectionState('disconnected');
    isInitialized = false;

    console.log('[GatewayInit] Gateway shutdown complete');
  } catch (error) {
    console.error('[GatewayInit] Error during shutdown:', error);
  }
}

export function isGatewayInitialized(): boolean {
  return isInitialized;
}
