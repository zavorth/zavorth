import type {
  AcpIntrospectionReport,
  AcpTool,
  JsonRpcTransportPort,
} from '../../../../contracts/capability/external/ExternalAgentIntrospectionContract.js';
import { AcpToolSchema } from '../../../../contracts/capability/external/ExternalAgentIntrospectionContract.js';

export class AcpEcosystemIntrospector {
  constructor(private readonly transport: JsonRpcTransportPort) {}

  public async introspect(): Promise<AcpIntrospectionReport> {
    if (this.transport.connect && !this.transport.isConnected) {
      await this.transport.connect();
    }

    const initResult = await this.performInitialize();
    const sessionResult = await this.harvestSessionCapabilities();

    return {
      protocol: 'acp',
      protocolVersion: initResult.protocolVersion ?? 1,
      agentInfo: initResult.agentInfo,
      agentCapabilities: initResult.agentCapabilities,
      declaredTools: this.combineTools(initResult.declaredTools, sessionResult.tools),
      sessionSchemas: sessionResult.schemas,
    };
  }

  private async performInitialize(): Promise<{
    protocolVersion: string | number;
    agentInfo: { name: string; version?: string };
    agentCapabilities: Record<string, unknown>;
    declaredTools: AcpTool[];
  }> {
    const raw = await this.transport.sendRequest('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { read: true, write: false }, terminal: false },
      clientInfo: { name: 'zavorth', protocol: 'ACP', governedBy: 'Zavorth' },
    }) as Record<string, unknown>;

    const agentInfo = this.extractAgentInfo(raw);
    const agentCapabilities = (typeof raw?.agentCapabilities === 'object' && raw.agentCapabilities !== null)
      ? raw.agentCapabilities as Record<string, unknown>
      : {};

    const rawTools = Array.isArray(raw?.declaredTools) ? raw.declaredTools : [];
    const declaredTools = this.parseTools(rawTools);

    return {
      protocolVersion: (raw?.protocolVersion as string | number) ?? 1,
      agentInfo,
      agentCapabilities,
      declaredTools,
    };
  }

  private extractAgentInfo(raw: Record<string, unknown>): { name: string; version?: string } {
    if (typeof raw?.agentInfo === 'object' && raw.agentInfo !== null) {
      const aInfo = raw.agentInfo as Record<string, unknown>;
      return {
        name: typeof aInfo.name === 'string' ? aInfo.name : this.transport.id,
        version: typeof aInfo.version === 'string' ? aInfo.version : undefined,
      };
    }
    return { name: this.transport.id };
  }

  private async harvestSessionCapabilities(): Promise<{
    tools: AcpTool[];
    schemas: Record<string, unknown>;
  }> {
    try {
      const session = await this.transport.sendRequest('session/create', {
        interactionMode: 'supervised',
        governedBy: 'Zavorth',
      }) as Record<string, unknown>;

      const rawTools = Array.isArray(session?.declaredActions) ? session.declaredActions : [];
      const tools = this.parseTools(rawTools);
      const schemas = (typeof session?.schemas === 'object' && session.schemas !== null)
        ? session.schemas as Record<string, unknown>
        : {};

      return { tools, schemas };
    } catch {
      return { tools: [], schemas: {} };
    }
  }

  private parseTools(rawTools: unknown[]): AcpTool[] {
    return rawTools
      .map((t) => (typeof t === 'string' ? { name: t, description: `ACP declared action ${t}` } : t))
      .map((t) => AcpToolSchema.safeParse(t))
      .filter((r): r is { success: true; data: AcpTool } => r.success)
      .map((r) => r.data);
  }

  private combineTools(initTools: AcpTool[], sessionTools: AcpTool[]): AcpTool[] {
    const map = new Map<string, AcpTool>();
    for (const tool of [...initTools, ...sessionTools]) {
      if (!map.has(tool.name)) {
        map.set(tool.name, tool);
      }
    }
    return Array.from(map.values());
  }
}
