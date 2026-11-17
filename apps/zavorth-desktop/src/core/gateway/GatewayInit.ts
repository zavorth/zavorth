// Gateway Initialization
// Bootstraps the gateway client and stores on app startup.

import { initializeRendererGatewayClient, disconnectRendererGatewayClient } from './RendererGatewayClient.js';
import {
  loadBotsFromGateway,
  loadSessionsFromGateway,
  loadGroupsFromGateway,
  setupChatEventHandlers,
  setupConnectionStatusHandlers,
  gatewayConnectionStateStore,
} from './GatewayStores.js';

// ============================================================================
// Initialization State
// ============================================================================

let isInitialized = false;
let chatEventCleanup: (() => void) | null = null;
let connectionEventCleanup: (() => void) | null = null;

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

export async function initializeGateway(options: GatewayInitOptions = {}): Promise<void> {
  if (isInitialized) {
    console.warn('[GatewayInit] Already initialized');
    return;
  }

  try {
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
        // The connection state is what tells a surface whether "there is
        // nothing here" or "the gateway is not answering". It has to mirror
        // the client, not latch once on the first 'ready'.
        gatewayConnectionStateStore.set(state);
        if (state === 'connected' && dataLoaded === false) {
          void loadHarnessData();
        }
      },
      onEvent: (name, payload) => {
        // Could log all events for debugging
      },
      onServerRequest: async (method, params) => {
        // Handle server requests (approvals, clarifies, etc.)
        console.log('[GatewayInit] Server request:', method, params);
        return { handled: false };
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