// Gateway Initialization
// Bootstraps the gateway client and stores on app startup.

import { initializeRendererGatewayClient, disconnectRendererGatewayClient } from './RendererGatewayClient.js';
import { registerSurfaceServerRequest } from '../surfaces/SurfaceServerRequests';
import { islandModeStore, islandViewPayloadStore, islandViewStore } from '../surfaces/FloatingSurfaceBus';
import type {
  ApprovalResult,
  ApprovalServerRequestParams,
  ClarifyRequestParams,
} from '@zavorth/gateway-client-core';
import {
  chatSessionIdStore,
  loadBotsFromGateway,
  loadSessionsFromGateway,
  loadGroupsFromGateway,
  setupChatEventHandlers,
  setupConnectionStatusHandlers,
} from './GatewayStores.js';
import { notifyApprovalRequired } from '../notifications/NativeNotificationsBus';
import { startNativeNotificationActivationHandling } from '../notifications/NativeNotificationActivation';

// ============================================================================
// Initialization State
// ============================================================================

let isInitialized = false;
let chatEventCleanup: (() => void) | null = null;
let connectionEventCleanup: (() => void) | null = null;
let notificationActivationCleanup: (() => void) | null = null;

// ============================================================================
// Public API
// ============================================================================

export interface GatewayInitOptions {
  /** Called when gateway connection state changes */
  onConnectionChange?: (state: 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'failed') => void;
  /** Called when bots are loaded */
  onBotsLoaded?: (bots: readonly unknown[]) => void;
  /** Called when sessions are loaded */
  onSessionsLoaded?: (sessions: readonly unknown[]) => void;
  /** Called on error */
  onError?: (error: Error) => void;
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
        await Promise.all([loadBotsFromGateway(), loadSessionsFromGateway(), loadGroupsFromGateway()]);
        dataLoaded = true;
      } catch (error: unknown) {
        console.error('[GatewayInit] Harness data load failed:', error);
      }
    };

    // Initialize the gateway client
    const client = await initializeRendererGatewayClient({
      onStateChange: (state) => {
        options.onConnectionChange?.(state);
        if (state === 'connected' && dataLoaded === false) {
          void loadHarnessData();
        }
      },
      onEvent: (name, payload) => {
        // Could log all events for debugging
      },
      onServerRequest: async (method, params) => {
        if (method === 'approval') {
          return handleApprovalServerRequest(params as ApprovalServerRequestParams);
        }
        if (method === 'clarify') {
          const request = params as ClarifyRequestParams;
          islandModeStore.set('expanded');
          islandViewPayloadStore.set({
            serverRequestId: String(request.requestId),
            detail: request.question,
            options: request.options,
          });
          islandViewStore.set(request.options?.length ? 'choose' : 'question');
          return registerSurfaceServerRequest(String(request.requestId), 'clarify');
        }
        throw new Error(`No desktop consumer for gateway server request: ${method}`);
      },
    });

    // Wait for gateway to be ready
    await client.waitUntilReady();

    // Load initial data
    await loadHarnessData();

    // Set up event handlers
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

    await disconnectRendererGatewayClient();
    isInitialized = false;

    console.log('[GatewayInit] Gateway shutdown complete');
  } catch (error) {
    console.error('[GatewayInit] Error during shutdown:', error);
  }
}

export function isGatewayInitialized(): boolean {
  return isInitialized;
}