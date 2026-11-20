/**
 * GatewayClientRegistry — Registry dinâmico de transports e clients universais.
 *
 * - Superfícies registram seu transport no bootstrap
 * - Clients são criados sob demanda por transportKey + sessionId
 * - Agentic: discovery de capabilities, auto-seleção de transport
 * - Zero hardcoded platforms
 */
import { UniversalGatewayClient } from './UniversalGatewayClient.js';
import type { GatewayTransportAdapter, TransportCapabilities } from '@zavorth/domain/gateway/contracts/GatewayControlProtocol.js';

export interface GatewayClientRegistryDeps {
  // Permite injetar transports no registro (testes, composição)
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
  // Transport Registration (bootstrap de superfícies)
  // ==========================================

  /**
   * Registra um transport para uma superfície/canal.
   * Chamado UMA VEZ no bootstrap de cada superfície.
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
   * Remove um transport (shutdown de superfície).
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
  // Client Access (uso por superfícies/código)
  // ==========================================

  /**
   * Obtém client universal para um transport registrado.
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
   * Tenta obter client, retorna null se transport não registrado.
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
   * Útil para LLM/agente decidir qual usar.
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
   * Obtém client auto-selecionado para capabilities.
   * Lança se nenhum transport satisfaz.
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