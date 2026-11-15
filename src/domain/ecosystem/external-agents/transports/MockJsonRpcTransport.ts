import type { JsonRpcTransportPort } from '../../../../contracts/capability/external/ExternalAgentIntrospectionContract.js';

export type MockMethodHandler = (params?: Record<string, unknown>) => Promise<unknown> | unknown;

export class MockJsonRpcTransport implements JsonRpcTransportPort {
  public readonly id: string;
  private connected = false;
  private readonly handlers = new Map<string, MockMethodHandler>();
  private readonly callHistory: Array<{ method: string; params?: Record<string, unknown> }> = [];

  constructor(id = 'mock-jsonrpc-transport') {
    this.id = id;
  }

  public get isConnected(): boolean {
    return this.connected;
  }

  public async connect(): Promise<void> {
    this.connected = true;
  }

  public setHandler(method: string, handler: MockMethodHandler): void {
    this.handlers.set(method, handler);
  }

  public getHistory(): ReadonlyArray<{ method: string; params?: Record<string, unknown> }> {
    return this.callHistory;
  }

  public async sendRequest(method: string, params?: Record<string, unknown>): Promise<unknown> {
    if (!this.connected) {
      throw new Error(`Transport "${this.id}" is not connected.`);
    }

    this.callHistory.push({ method, params });
    const handler = this.handlers.get(method);
    if (!handler) {
      throw new Error(`JSON-RPC Error [-32601]: Method "${method}" not found on transport "${this.id}".`);
    }

    return await handler(params);
  }

  public async close(): Promise<void> {
    this.connected = false;
  }
}
