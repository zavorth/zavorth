// Client Factory — Web Implementation
// Creates WebSocket transport and web platform bridge.

import type {
  ClientFactory,
  TransportConfig,
  WsTransportConfig,
  GatewayClient,
  PlatformBridge,
} from '@zavorth/gateway-client-core/transport.js';

import { WsTransport } from '@zavorth/gateway-client-core/ws-transport.js';
import { WebPlatformBridge } from './platform-web.js';
import { createGatewayClient } from '@zavorth/gateway-client-core/client.js';
import { BaseClientFactory } from '@zavorth/gateway-client-core/factory.js';

// ============================================================================
// Web Client Factory Implementation
// ============================================================================

export class WebClientFactory extends BaseClientFactory {
  createGatewayClient(config: TransportConfig | WsTransportConfig): GatewayClient {
    // Web always uses WebSocket transport
    if (!('url' in config)) {
      throw new Error('WebSocket transport requires a URL');
    }
    const transport = new WsTransport(config as WsTransportConfig);
    return createGatewayClient(transport);
  }

  createPlatformBridge(): PlatformBridge {
    return new WebPlatformBridge();
  }
}

// ============================================================================
// Auto-initialize factory when imported in browser
// ============================================================================

declare global {
  interface Window {
    zavorthDesktop?: unknown;
  }
}

if (typeof window !== 'undefined' && !window.zavorthDesktop) {
  import('@zavorth/gateway-client-core/factory.js').then(({ setClientFactory }) => {
    setClientFactory(new WebClientFactory());
  });
}