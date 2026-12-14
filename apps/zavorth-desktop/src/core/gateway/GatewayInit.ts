import type {
  ApprovalResult,
  ApprovalServerRequestParams,
  ConnectionState,
  GatewayClient,
} from '@zavorth/gateway-client-core';
import {
  islandModeStore,
  islandViewPayloadStore,
  islandViewStore,
} from '../surfaces/FloatingSurfaceBus.js';
import { registerSurfaceServerRequest } from '../surfaces/SurfaceServerRequests.js';
import { notifyApprovalRequired } from '../notifications/NativeNotificationsBus.js';
import { startNativeNotificationActivationHandling } from '../notifications/NativeNotificationActivation.js';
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
  serverRequestsStore,
  type SupportedServerRequestMethod,
} from './serverRequestsStore.js';
import { readActiveSurfaceWindow } from '../workspace/ambientPanelContext.js';
import { handlePreviewActServerRequest } from '../workspace/previewActGateway.js';
import { requestMissingTranslations } from '../i18n/LocaleBus.js';
import { rendererLogger } from '../logging/rendererLogger.js';
import { refreshGatewayStatus } from '../shell/LayoutBus.js';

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

async function dispatchIncomingServerRequest(
  method: string,
  params: unknown,
): Promise<unknown> {
  if (method === 'surface.read_window' || method === 'read_active_surface_window') {
    const req = (params && typeof params === 'object' ? params : {}) as {
      offsetChars?: number;
      maxChars?: number;
    };
    const windowResult = await readActiveSurfaceWindow({
      offset: typeof req.offsetChars === 'number' ? req.offsetChars : undefined,
      limit: typeof req.maxChars === 'number' ? req.maxChars : undefined,
    });
    return windowResult ?? { ok: false, reason: 'No active side-panel surface is open.' };
  }
  if (method === 'preview.act') {
    return handlePreviewActServerRequest(params);
  }
  return handleIncomingServerRequest(method as SupportedServerRequestMethod, params);
}

export function handleApprovalServerRequest(
  request: ApprovalServerRequestParams,
): Promise<ApprovalResult> {
  const pendingRequest = registerSurfaceServerRequest(String(request.requestId), 'approval');
  islandModeStore.set('expanded');
  islandViewPayloadStore.set({
    approvalId: request.approval.id,
    serverRequestId: String(request.requestId),
    sessionId: request.approval.sessionId,
    title: request.approval.title,
    detail: request.approval.description,
  });
  islandViewStore.set('approval');
  void notifyApprovalRequired(request, chatSessionIdStore.get() ?? '');
  return pendingRequest as Promise<ApprovalResult>;
}

/**
 * Registers server-initiated request handlers (`approval`, `clarify`, `sudo`,
 * `secret`, and `surface.read_window`) on a GatewayClient and returns a single cleanup handle.
 */
export function registerGatewayServerRequestHandlers(client: GatewayClient): () => void {
  const unsubscribers = REGISTERED_SERVER_REQUEST_METHODS.map((method) =>
    client.onServerRequest(method, (params) => dispatchIncomingServerRequest(method, params)),
  );
  unsubscribers.push(
    client.onServerRequest('preview.act', (params) =>
      dispatchIncomingServerRequest('preview.act', params),
    ),
  );
  return () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}

let initPromise: Promise<void> | null = null;

export async function initializeGateway(options: GatewayInitOptions = {}): Promise<void> {
  if (isInitialized) {
    rendererLogger.warn('[GatewayInit] Already initialized');
    return;
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    try {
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
        rendererLogger.error('[GatewayInit] Harness data load failed:', error);
      }
    };

    const client = await initializeRendererGatewayClient({
      onStateChange: (state) => {
        options.onConnectionChange?.(state);
        syncGatewayConnectionState(state);

        if (state === 'connected') {
          resumeAllReconnectedQueues();
          void requestMissingTranslations();
          if (!dataLoaded) {
            void loadHarnessData();
          }
          return;
        }

        if (state === 'disconnected' || state === 'failed' || state === 'reconnecting') {
          parkAllOfflineQueues();
        }
      },
      onServerRequest: (method, params) => dispatchIncomingServerRequest(method, params),
    });

    serverRequestCleanup = registerGatewayServerRequestHandlers(client);

    await client.waitUntilReady();
    syncGatewayConnectionState(client.state);
    // Connection facts (endpoint + profile) are the session owner identity, so
    // they must be current before the first list stamps its rows.
    await refreshGatewayStatus();

    await loadHarnessData();

    chatEventCleanup = setupChatEventHandlers();
    connectionEventCleanup = setupConnectionStatusHandlers();

    isInitialized = true;
    rendererLogger.info('[GatewayInit] Gateway initialized successfully');
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    rendererLogger.error('[GatewayInit] Failed to initialize gateway:', err);
    options.onError?.(err);
    throw err;
  } finally {
    initPromise = null;
  }
  })();

  return initPromise;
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

    rejectAllPendingServerRequests('Gateway shutdown');
    parkAllOfflineQueues();
    await disconnectRendererGatewayClient();
    syncGatewayConnectionState('disconnected');
    isInitialized = false;

    rendererLogger.info('[GatewayInit] Gateway shutdown complete');
  } catch (error) {
    rendererLogger.error('[GatewayInit] Error during shutdown:', error);
  }
}

export function isGatewayInitialized(): boolean {
  return isInitialized;
}
