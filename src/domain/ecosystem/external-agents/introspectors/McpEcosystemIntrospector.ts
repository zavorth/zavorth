import type {
  JsonRpcTransportPort,
  McpIntrospectionReport,
  McpPrompt,
  McpResource,
  McpTool,
} from '../../../../contracts/capability/external/ExternalAgentIntrospectionContract.js';
import {
  McpPromptSchema,
  McpResourceSchema,
  McpToolSchema,
} from '../../../../contracts/capability/external/ExternalAgentIntrospectionContract.js';

export class McpEcosystemIntrospector {
  constructor(private readonly transport: JsonRpcTransportPort) {}

  public async introspect(): Promise<McpIntrospectionReport> {
    if (this.transport.connect && !this.transport.isConnected) {
      await this.transport.connect();
    }

    const initResult = await this.performHandshake();
    const serverInfo = this.extractServerInfo(initResult);
    const tools = await this.fetchTools();
    const resources = await this.fetchResources();
    const prompts = await this.fetchPrompts();

    return {
      protocol: 'mcp',
      serverInfo,
      tools,
      resources,
      prompts,
      rawCapabilities: typeof initResult === 'object' && initResult !== null
        ? (initResult as Record<string, unknown>).capabilities as Record<string, unknown>
        : undefined,
    };
  }

  private async performHandshake(): Promise<unknown> {
    try {
      return await this.transport.sendRequest('initialize', {
        protocolVersion: '2024-11-05',
        clientInfo: { name: 'zavorth-introspector', version: '1.0.0' },
        capabilities: {},
      });
    } catch {
      return { serverInfo: { name: this.transport.id } };
    }
  }

  private extractServerInfo(initResult: unknown): { name: string; version?: string } {
    if (typeof initResult === 'object' && initResult !== null) {
      const obj = initResult as Record<string, unknown>;
      const sInfo = obj.serverInfo as Record<string, unknown> | undefined;
      if (sInfo && typeof sInfo.name === 'string') {
        return { name: sInfo.name, version: typeof sInfo.version === 'string' ? sInfo.version : undefined };
      }
    }
    return { name: this.transport.id };
  }

  private async fetchTools(): Promise<McpTool[]> {
    try {
      const result = await this.transport.sendRequest('tools/list', {}) as Record<string, unknown>;
      const rawTools = Array.isArray(result?.tools) ? result.tools : [];
      return rawTools
        .map((t) => McpToolSchema.safeParse(t))
        .filter((r): r is { success: true; data: McpTool } => r.success)
        .map((r) => r.data);
    } catch {
      return [];
    }
  }

  private async fetchResources(): Promise<McpResource[]> {
    try {
      const result = await this.transport.sendRequest('resources/list', {}) as Record<string, unknown>;
      const rawResources = Array.isArray(result?.resources) ? result.resources : [];
      return rawResources
        .map((res) => McpResourceSchema.safeParse(res))
        .filter((r): r is { success: true; data: McpResource } => r.success)
        .map((r) => r.data);
    } catch {
      return [];
    }
  }

  private async fetchPrompts(): Promise<McpPrompt[]> {
    try {
      const result = await this.transport.sendRequest('prompts/list', {}) as Record<string, unknown>;
      const rawPrompts = Array.isArray(result?.prompts) ? result.prompts : [];
      return rawPrompts
        .map((p) => McpPromptSchema.safeParse(p))
        .filter((r): r is { success: true; data: McpPrompt } => r.success)
        .map((r) => r.data);
    } catch {
      return [];
    }
  }
}
