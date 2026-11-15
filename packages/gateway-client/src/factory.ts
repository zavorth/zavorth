// Client Factory — Creates the appropriate transport and platform bridge for the current environment.

import type {
  ClientFactory,
  TransportConfig,
  WsTransportConfig,
  GatewayClient,
  PlatformBridge,
} from './transport.js';

import { IpcTransport } from './ipc-transport.js';
import { WsTransport } from './ws-transport.js';
import { createGatewayClient } from './client.js';
import { DesktopPlatformBridge } from './platform-desktop.js';
import { WebPlatformBridge } from './platform-web.js';

// ============================================================================
// Environment Detection
// ============================================================================

function isElectronRenderer(): boolean {
  return typeof window !== 'undefined' && !!window.zavorthDesktop;
}

function isWeb(): boolean {
  return typeof window !== 'undefined' && !isElectronRenderer();
}

// ============================================================================
// Client Factory Implementation
// ============================================================================

export class DefaultClientFactory implements ClientFactory {
  createGatewayClient(config: TransportConfig | WsTransportConfig): GatewayClient {
    let transport: any;

    if (isElectronRenderer()) {
      // Desktop: use IPC transport
      transport = new IpcTransport(config as TransportConfig);
    } else if (isWeb()) {
      // Web: use WebSocket transport
      if (!('url' in config)) {
        throw new Error('WebSocket transport requires a URL');
      }
      transport = new WsTransport(config as WsTransportConfig);
    } else {
      throw new Error('Unknown environment: not Electron renderer or web');
    }

    return createGatewayClient(transport);
  }

  createPlatformBridge(): PlatformBridge {
    if (isElectronRenderer()) {
      return new DesktopPlatformBridge();
    } else if (isWeb()) {
      return new WebPlatformBridge();
    } else {
      throw new Error('Unknown environment: not Electron renderer or web');
    }
  }
}

// ============================================================================
// Singleton Factory Instance
// ============================================================================

let factoryInstance: ClientFactory | null = null;

export function getClientFactory(): ClientFactory {
  if (!factoryInstance) {
    factoryInstance = new DefaultClientFactory();
  }
  return factoryInstance;
}

export function setClientFactory(factory: ClientFactory): void {
  factoryInstance = factory;
}

// ============================================================================
// Convenience Functions
// ============================================================================

export async function createDefaultGatewayClient(
  config?: Partial<TransportConfig> & Partial<WsTransportConfig>
): Promise<GatewayClient> {
  const factory = getClientFactory();
  const fullConfig: TransportConfig | WsTransportConfig = {
    clientId: `zavorth-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ...config,
  } as TransportConfig | WsTransportConfig;

  return factory.createGatewayClient(fullConfig);
}

export function createDefaultPlatformBridge(): PlatformBridge {
  return getClientFactory().createPlatformBridge();
}