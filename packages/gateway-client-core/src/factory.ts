// Client Factory — Base types and singleton management.
// Platform-specific implementations are in @zavorth/gateway-client-desktop and @zavorth/gateway-client-web.

import type {
  ClientFactory,
  TransportConfig,
  WsTransportConfig,
  GatewayClient,
  PlatformBridge,
} from './transport.js';

// ============================================================================
// Singleton Factory Instance
// ============================================================================

let factoryInstance: ClientFactory | null = null;

export function getClientFactory(): ClientFactory {
  if (!factoryInstance) {
    throw new Error('ClientFactory not initialized. Call setClientFactory() with a platform-specific implementation first.');
  }
  return factoryInstance;
}

export function setClientFactory(factory: ClientFactory): void {
  factoryInstance = factory;
}

// ============================================================================
// Base Factory Class (for platform-specific implementations to extend)
// ============================================================================

export abstract class BaseClientFactory implements ClientFactory {
  abstract createGatewayClient(config: TransportConfig | WsTransportConfig): GatewayClient;
  abstract createPlatformBridge(): PlatformBridge;
}

// ============================================================================
// Convenience Functions (require factory to be set)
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