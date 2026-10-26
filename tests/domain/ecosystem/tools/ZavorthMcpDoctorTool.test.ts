import { ZavorthMcpDoctorTool } from '../../../../src/domain/ecosystem/tools/ZavorthMcpDoctorTool.js';
import type { ResolvedMcpServerManifestEntry } from '../../../../src/domain/ecosystem/mcp/McpManifest.js';

function configuredEntries(): ResolvedMcpServerManifestEntry[] {
  return [
    {
      id: 'filesystem_mcp',
      enabled: true,
      transport: 'stdio',
      command: 'npx.cmd',
      args: ['-y', 'server-filesystem'],
      env: {},
      allowedEnv: ['PATH'],
      url: null,
      headers: {},
      headerRefs: {},
    },
    {
      id: 'postgres_mcp',
      enabled: true,
      transport: 'stdio',
      command: 'npx.cmd',
      args: ['-y', 'server-postgres'],
      env: {},
      allowedEnv: ['PATH'],
      url: null,
      headers: {},
      headerRefs: {},
    },
  ];
}

function fakeRuntime() {
  return {
    readSnapshot: () => ({
      generatedAt: '2026-10-16T00:00:00.000Z',
      entries: [
        {
          id: 'filesystem_mcp',
          status: 'connected',
          enabled: true,
          transport: 'stdio',
          endpoint: null,
          command: 'npx.cmd',
          toolCount: 2,
          toolNames: ['read_file', 'write_file'],
          lastError: null,
          lastConnectedAt: '2026-10-15T23:00:00.000Z',
        },
      ],
      summary: {},
    }),
    healthProbe: async (serverId: string) =>
      serverId === 'filesystem_mcp'
        ? {
          serverId,
          status: 'online',
          latencyMs: 12,
          toolCount: 2,
          serverVersion: '2024-11-05',
          error: null,
        }
        : null,
  };
}

function buildTool(): ZavorthMcpDoctorTool {
  return new ZavorthMcpDoctorTool({
    manifestLoader: { load: configuredEntries },
    getRuntime: fakeRuntime,
  });
}

describe('ZavorthMcpDoctorTool (real-state doctor)', () => {
  it('inspects all configured MCP servers', async () => {
    const tool = buildTool();
    const result = JSON.parse(await tool.execute({ action: 'inspect_all' }));

    expect(result.status).toBe('success');
    expect(result.totalServers).toBe(2);
    expect(result.servers).toBeInstanceOf(Array);
    const filesystem = result.servers.find((server: { serverId: string }) => server.serverId === 'filesystem_mcp');
    expect(filesystem.status).toBe('online');
    expect(filesystem.runtimeStatus).toBe('connected');
  });

  it('pings a configured server with the live handshake probe', async () => {
    const tool = buildTool();
    const result = JSON.parse(await tool.execute({ action: 'ping', serverId: 'filesystem_mcp' }));

    expect(result.status).toBe('success');
    expect(result.server.status).toBe('online');
    expect(result.server.latencyMs).toBe(12);
    expect(result.message).toContain('handshake latency: 12ms');
  });

  it('returns not_found for a server absent from the manifest', async () => {
    const tool = buildTool();
    const result = JSON.parse(await tool.execute({ action: 'ping', serverId: 'invalid_mcp' }));

    expect(result.status).toBe('not_found');
    expect(result.message).toContain('not configured in the manifest');
  });

  it('fails loud when ping has no serverId', async () => {
    const tool = buildTool();
    const result = JSON.parse(await tool.execute({ action: 'ping' }));
    expect(result.status).toBe('error');
  });

  it('rejects unknown actions', async () => {
    const tool = buildTool();
    const result = JSON.parse(await tool.execute({ action: 'toggle_tool' }));
    expect(result.status).toBe('error');
  });

  it('reports manifest-only state when the runtime is not wired', async () => {
    const tool = new ZavorthMcpDoctorTool({
      manifestLoader: { load: configuredEntries },
      getRuntime: () => null,
    });
    const result = JSON.parse(await tool.execute({ action: 'inspect_all' }));

    expect(result.status).toBe('success');
    expect(result.servers.every((server: { status: string }) => server.status === 'offline')).toBe(true);
  });
});
