// Gateway Client Tests — Transport Contract Tests

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type {
  Transport,
  TransportConfig,
  ConnectionState,
  GatewayEventName,
  GatewayEventMap,
  RequestId,
} from './transport';

// ============================================================================
// Mock Transport for Testing
// ============================================================================

class MockTransport implements Transport {
  #state: ConnectionState = 'disconnected';
  #eventHandlers = new Map<GatewayEventName, Set<(payload: unknown) => void>>();
  #serverRequestHandlers = new Map<string, (params: unknown) => Promise<unknown>>();
  #pendingCalls = new Map<RequestId, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  #config: TransportConfig;
  #callLog: Array<{ method: string; params: unknown }> = [];

  constructor(config: TransportConfig) {
    this.#config = config;
  }

  get state(): ConnectionState {
    return this.#state;
  }

  async connect(): Promise<void> {
    this.#state = 'connected';
    this.#config.onStateChange?.('connected');
  }

  async disconnect(): Promise<void> {
    this.#state = 'disconnected';
    this.#config.onStateChange?.('disconnected');
  }

  async call<M extends string, P, R>(method: M, params: P): Promise<R> {
    this.#callLog.push({ method, params });
    return { success: true } as R;
  }

  async notify(method: string, params: unknown): Promise<void> {
    this.#callLog.push({ method, params });
  }

  on<K extends GatewayEventName>(name: K, handler: (payload: GatewayEventMap[K]) => void): () => void {
    if (!this.#eventHandlers.has(name)) {
      this.#eventHandlers.set(name, new Set());
    }
    this.#eventHandlers.get(name)!.add(handler as (payload: unknown) => void);
    return () => this.#eventHandlers.get(name)?.delete(handler as (payload: unknown) => void);
  }

  onServerRequest<K extends keyof import('@zavorth/gateway-protocol').ServerRequestMap>(
    method: K,
    handler: (params: import('@zavorth/gateway-protocol').ServerRequestMap[K]['params']) => Promise<import('@zavorth/gateway-protocol').ServerRequestMap[K]['result']>
  ): () => void {
    this.#serverRequestHandlers.set(method, handler as (params: unknown) => Promise<unknown>);
    return () => this.#serverRequestHandlers.delete(method);
  }

  // Test helpers
  getCallLog() {
    return [...this.#callLog];
  }

  clearCallLog() {
    this.#callLog = [];
  }

  emitEvent<K extends GatewayEventName>(name: K, payload: GatewayEventMap[K]): void {
    const handlers = this.#eventHandlers.get(name);
    if (handlers) {
      for (const handler of handlers) {
        handler(payload);
      }
    }
    this.#config.onEvent?.(name, payload);
  }

  async handleServerRequest(method: string, params: unknown): Promise<unknown> {
    const handler = this.#serverRequestHandlers.get(method);
    if (handler) {
      return handler(params);
    }
    throw new Error(`No handler for ${method}`);
  }
}

// ============================================================================
// Tests
// ============================================================================

describe('Transport Contract', () => {
  let transport: MockTransport;
  let config: TransportConfig;
  let stateChanges: ConnectionState[];

  beforeEach(() => {
    stateChanges = [];
    config = {
      clientId: 'test-client',
      onStateChange: (state) => stateChanges.push(state),
      onEvent: vi.fn(),
      onServerRequest: vi.fn(),
    };
    transport = new MockTransport(config);
  });

  afterEach(async () => {
    await transport.disconnect();
  });

  it('should start in disconnected state', () => {
    expect(transport.state).toBe('disconnected');
  });

  it('should transition to connected on connect', async () => {
    await transport.connect();
    expect(transport.state).toBe('connected');
    expect(stateChanges).toContain('connected');
  });

  it('should transition to disconnected on disconnect', async () => {
    await transport.connect();
    await transport.disconnect();
    expect(transport.state).toBe('disconnected');
    expect(stateChanges).toContain('disconnected');
  });

  it('should record calls', async () => {
    await transport.connect();
    await transport.call('session.create', { title: 'Test' });
    await transport.call('session.send', { sessionId: 'sess-1', content: 'Hello' });

    const log = transport.getCallLog();
    expect(log).toHaveLength(2);
    expect(log[0].method).toBe('session.create');
    expect(log[1].method).toBe('session.send');
  });

  it('should emit events to handlers', async () => {
    await transport.connect();
    const handler = vi.fn();

    transport.on('message.delta', handler);
    transport.emitEvent('message.delta', { text: 'Hello', sessionId: 'sess-1' });

    expect(handler).toHaveBeenCalledWith({ text: 'Hello', sessionId: 'sess-1' });
    expect(config.onEvent).toHaveBeenCalledWith('message.delta', { text: 'Hello', sessionId: 'sess-1' });
  });

  it('should handle server requests', async () => {
    await transport.connect();
    const handler = vi.fn().mockResolvedValue({ decision: 'allow', scope: 'once' });

    transport.onServerRequest('approval', handler);

    const result = await transport.handleServerRequest('approval', {
      requestId: 'req-1',
      approval: { id: 'appr-1', title: 'Test' },
    });

    expect(handler).toHaveBeenCalled();
    expect(result).toEqual({ decision: 'allow', scope: 'once' });
  });

  it('should cleanup handlers on unsubscribe', async () => {
    await transport.connect();
    const handler = vi.fn();

    const unsubscribe = transport.on('message.delta', handler);
    transport.emitEvent('message.delta', { text: '1', sessionId: 'sess-1' });
    expect(handler).toHaveBeenCalledTimes(1);

    unsubscribe();
    transport.emitEvent('message.delta', { text: '2', sessionId: 'sess-1' });
    expect(handler).toHaveBeenCalledTimes(1);
  });
});

describe('GatewayClientImpl', () => {
  let transport: MockTransport;
  let client: any;

  beforeEach(async () => {
    transport = new MockTransport({
      clientId: 'test-client',
      onStateChange: vi.fn(),
      onEvent: vi.fn(),
      onServerRequest: vi.fn(),
    });
    await transport.connect();

    // Dynamic import to avoid circular dependency
    const { GatewayClientImpl } = await import('./client');
    client = new GatewayClientImpl(transport);
  });

  afterEach(async () => {
    await transport.disconnect();
  });

  it('should create session', async () => {
    const result = await client.createSession({ title: 'Test Session', kind: 'chat' });
    expect(result).toEqual({ success: true });
    expect(transport.getCallLog()[0].method).toBe('session.create');
  });

  it('should list sessions', async () => {
    await client.listSessions({ limit: 10 });
    expect(transport.getCallLog()[0].method).toBe('session.list');
  });

  it('should send message', async () => {
    await client.sendMessage({ sessionId: 'sess-1' as any, content: 'Hello' });
    expect(transport.getCallLog()[0].method).toBe('session.send');
  });

  it('should list agents', async () => {
    await client.listAgents({});
    expect(transport.getCallLog()[0].method).toBe('agents.list');
  });

  it('should create group', async () => {
    await client.createGroup({
      title: 'Team',
      memberAgentIds: ['agent-1', 'agent-2'],
      leaderId: 'agent-1',
      routingPolicy: 'lead',
    });
    expect(transport.getCallLog()[0].method).toBe('groups.create');
  });

  it('should get MCP catalog', async () => {
    await client.getMcpCatalog({});
    expect(transport.getCallLog()[0].method).toBe('mcp.catalog');
  });

  it('should handle spend approval', async () => {
    await client.requestSpendApproval({
      id: 'spend-1',
      sessionId: 'sess-1' as any,
      serverId: 'server-1',
      toolName: 'search',
      estimatedCostUsd: 0.05,
      costUnit: 'call',
      confidence: 'high',
      requestedBy: { type: 'agent', id: 'agent-1' },
      scopeOptions: ['once', 'session'],
      defaultScope: 'once',
      expiresAt: Date.now() + 60000,
    });
    expect(transport.getCallLog()[0].method).toBe('mcp.spend.approve');
  });
});