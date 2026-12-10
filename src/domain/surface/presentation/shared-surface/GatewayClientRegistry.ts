/**
 * GatewayClientRegistry — Dynamic registry of transports and universal clients.
 *
 * - Surfaces register their transport at bootstrap
 * - Clients are created on demand by transportKey + sessionId
 * - Agentic: capability discovery, transport auto-selection
 * - Zero hardcoded platforms
 */
import { UniversalGatewayClient } from './UniversalGatewayClient.js';
import type { GatewayTransportAdapter, TransportCapabilities } from '@zavorth/domain/gateway/contracts/GatewayControlProtocol.js';

export interface GatewayClientRegistryDeps {
  // Allows injecting transports into the registry (tests, composition)
  initialTransports?: Map<string, GatewayTransportAdapter>;
}

export class GatewayClientRegistry {
  private readonly transports = new Map<string, GatewayTransportAdapter>();
  private readonly clients = new Map<string, UniversalGatewayClient>();

  constructor(deps: GatewayClientRegistryDeps = {}) {
    if (deps.initialTransports) {
      for (const [key, transport] of deps.initialTransports) {
        this.transports.set(key, transport);
      }
    }
  }

  // ==========================================
  // Transport Registration (surface bootstrap)
  // ==========================================

  /**
   * Registers a transport for a surface/channel.
   * Called ONCE during each surface's bootstrap.
   */
  registerTransport(key: string, transport: GatewayTransportAdapter): void {
    if (this.transports.has(key)) {
      throw new Error(`Transport already registered: ${key}`);
    }
    this.transports.set(key, transport);
  }

  /**
   * Substitui um transport (hot-swap, ex: reconnect WebSocket).
   */
  replaceTransport(key: string, transport: GatewayTransportAdapter): void {
    const existing = this.transports.get(key);
    if (existing) {
      existing.disconnect();
    }
    this.transports.set(key, transport);
    this.invalidateClientsForTransport(key);
  }

  /**
   * Removes a transport (surface shutdown).
   */
  unregisterTransport(key: string): void {
    const transport = this.transports.get(key);
    if (transport) {
      transport.disconnect();
      this.transports.delete(key);
      this.invalidateClientsForTransport(key);
    }
  }

  private invalidateClientsForTransport(transportKey: string): void {
    for (const [clientKey] of this.clients) {
      if (clientKey.startsWith(`${transportKey}:`)) {
        this.clients.delete(clientKey);
      }
    }
  }

  // ==========================================
  // Client Access (used by surfaces/code)
  // ==========================================

  /**
   * Gets the universal client for a registered transport.
   * Cria e cacheia por (transportKey, sessionId).
   */
  getClient(transportKey: string, defaultSessionId: string): UniversalGatewayClient {
    const transport = this.transports.get(transportKey);
    if (!transport) {
      const available = Array.from(this.transports.keys()).join(', ') || 'none';
      throw new Error(
        `Transport not registered: ${transportKey}. Available: ${available}. ` +
        `Did you call registerTransport() in your surface bootstrap?`
      );
    }

    const clientKey = `${transportKey}:${defaultSessionId}`;
    let client = this.clients.get(clientKey);
    if (!client) {
      client = new UniversalGatewayClient({ transport, defaultSessionId });
      this.clients.set(clientKey, client);
    }
    return client;
  }

  /**
   * Tries to get a client; returns null when the transport is not registered.
   */
  tryGetClient(transportKey: string, defaultSessionId: string): UniversalGatewayClient | null {
    const transport = this.transports.get(transportKey);
    if (!transport) return null;
    return this.getClient(transportKey, defaultSessionId);
  }

  // ==========================================
  // Agentic: Discovery & Auto-selection
  // ==========================================

  /**
   * Lista todos transports registrados com suas capabilities.
   * Useful for the LLM/agent to decide which one to use.
   */
  listTransports(): Array<{
    key: string;
    type: string;
    capabilities: TransportCapabilities;
    connected: boolean;
  }> {
    return Array.from(this.transports.entries()).map(([key, transport]) => ({
      key,
      type: transport.transportType,
      capabilities: transport.capabilities,
      connected: true, // TODO: expor estado real do transport
    }));
  }

  /**
   * Auto-seleciona o melhor transport para capabilities requeridas.
   * Score: streaming=10, bidirectional=5, persistent=3.
   */
  selectBestTransport(required: Partial<TransportCapabilities>): string | null {
    let best: string | null = null;
    let bestScore = -1;

    for (const [key, transport] of this.transports) {
      let score = 0;
      if (required.streaming && transport.capabilities.streaming) score += 10;
      if (required.bidirectional && transport.capabilities.bidirectional) score += 5;
      if (required.persistent && transport.capabilities.persistent) score += 3;
      if (score > bestScore) {
        bestScore = score;
        best = key;
      }
    }
    return best;
  }

  /**
   * Gets the auto-selected client for capabilities.
   * Throws when no transport satisfies the capabilities.
   */
  getBestClient(required: Partial<TransportCapabilities>, defaultSessionId: string): UniversalGatewayClient {
    const key = this.selectBestTransport(required);
    if (!key) {
      throw new Error(`No transport satisfies requirements: ${JSON.stringify(required)}`);
    }
    return this.getClient(key, defaultSessionId);
  }

  // ==========================================
  // Lifecycle
  // ==========================================

  async connectAll(): Promise<void> {
    await Promise.all(
      Array.from(this.transports.values()).map(t => t.connect().catch(() => {}))
    );
  }

  disconnectAll(): void {
    for (const transport of this.transports.values()) {
      transport.disconnect();
    }
    this.clients.clear();
  }

  // ==========================================
  // Introspection
  // ==========================================

  hasTransport(key: string): boolean {
    return this.transports.has(key);
  }

  getTransport(key: string): GatewayTransportAdapter | undefined {
    return this.transports.get(key);
  }

  getRegisteredKeys(): string[] {
    return Array.from(this.transports.keys());
  }
}

// ==========================================
// Singleton Global (para uso simples)
// ==========================================
let globalRegistry: GatewayClientRegistry | null = null;

export function getGlobalGatewayClientRegistry(): GatewayClientRegistry {
  globalRegistry ??= new GatewayClientRegistry();
  return globalRegistry;
}

export function setGlobalGatewayClientRegistry(registry: GatewayClientRegistry): void {
  globalRegistry = registry;
}

export function resetGlobalGatewayClientRegistry(): void {
  if (globalRegistry) {
    globalRegistry.disconnectAll();
    globalRegistry = null;
  }
}