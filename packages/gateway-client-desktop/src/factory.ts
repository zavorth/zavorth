// Client Factory — Desktop (Electron) Implementation
// Creates IPC transport and desktop platform bridge.

import type {
  ClientFactory,
  TransportConfig,
  WsTransportConfig,
  GatewayClient,
  PlatformBridge,
} from '@zavorth/gateway-client-core/transport.js';

import { IpcTransport } from './ipc-transport.js';
import { DesktopPlatformBridge } from './platform-desktop.js';
import { createGatewayClient } from '@zavorth/gateway-client-core/client.js';
import { BaseClientFactory } from '@zavorth/gateway-client-core/factory.js';

// ============================================================================
// Desktop Client Factory Implementation
// ============================================================================

export class DesktopClientFactory extends BaseClientFactory {
  createGatewayClient(config: TransportConfig | WsTransportConfig): GatewayClient {
    // Desktop always uses IPC transport
    const transport = new IpcTransport(config as TransportConfig);
    return createGatewayClient(transport);
  }

  createPlatformBridge(): PlatformBridge {
    return new DesktopPlatformBridge();
  }
}

// ============================================================================
// Auto-initialize factory when imported in Electron renderer
// ============================================================================

declare global {
  interface Window {
    zavorthDesktop?: unknown;
  }
}

if (typeof window !== 'undefined' && Boolean(window.zavorthDesktop)) {
  import('@zavorth/gateway-client-core/factory.js').then(({ setClientFactory }) => {
    setClientFactory(new DesktopClientFactory());
  });
}