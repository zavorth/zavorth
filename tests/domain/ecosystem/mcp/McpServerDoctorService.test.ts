import { McpServerDoctorService } from '../../../../src/domain/ecosystem/mcp/McpServerDoctorService.js';
import type { ResolvedMcpServerManifestEntry } from '../../../../src/domain/ecosystem/mcp/McpManifest.js';

function configuredEntry(
  overrides: Partial<ResolvedMcpServerManifestEntry> = {},
): ResolvedMcpServerManifestEntry {
  return {
    id: 'filesystem',
    enabled: true,
    transport: 'stdio',
    command: 'npx.cmd',
    args: ['-y', 'server-filesystem'],
    env: {},
    allowedEnv: ['PATH'],
    url: null,
    headers: {},
    headerRefs: {},
    ...overrides,
  };
}

function fakeRuntime(overrides: Record<string, unknown> = {}) {
  return {
    readSnapshot: () => ({
      generatedAt: '2026-10-16T00:00:00.000Z',
      entries: [
        {
          id: 'filesystem',
          status: 'connected',
          enabled: true,
          transport: 'stdio',
          endpoint: null,
          command: 'npx.cmd',
          toolCount: 2,
          toolNames: ['read_file', 'write_file'],
          capability: 'filesystem',
          lastError: null,
          lastConnectedAt: '2026-10-15T23:00:00.000Z',
        },
      ],
      summary: {},
    }),
    healthProbe: async (serverId: string) =>
      serverId === 'filesystem'
        ? {
          serverId,
          status: 'online',
          latencyMs: 12,
          toolCount: 2,
          serverVersion: '2024-11-05',
          error: null,
        }
        : null,
    ...overrides,
  };
}

describe('McpServerDoctorService (real-state inspector)', () => {
  it('inspects configured servers with live probe data for connected ones', async () => {
    const deps = {
      configured: [
        configuredEntry(),
        configuredEntry({ id: 'postgres', command: 'npx.cmd server-postgres' }),
      ],
      runtime: fakeRuntime(),
    };

    const reports = await McpServerDoctorService.inspectAll(deps);

    expect(reports).toHaveLength(2);

    const filesystem = reports.find((report) => report.serverId === 'filesystem');
    expect(filesystem).toBeDefined();
    expect(filesystem?.runtimeStatus).toBe('connected');
    expect(filesystem?.status).toBe('online');
    expect(filesystem?.latencyMs).toBe(12);
    expect(filesystem?.protocolVersion).toBe('2024-11-05');
    expect(filesystem?.toolCount).toBe(2);
    expect(filesystem?.toolNames).toEqual(['read_file', 'write_file']);

    const postgres = reports.find((report) => report.serverId === 'postgres');
    expect(postgres?.runtimeStatus).toBe('manifest_only');
    expect(postgres?.status).toBe('offline');
    expect(postgres?.latencyMs).toBeNull();
  });

  it('inspects a single server and returns null for unknown ids', async () => {
    const deps = { configured: [configuredEntry()], runtime: fakeRuntime() };

    const report = await McpServerDoctorService.inspectServer(deps, 'filesystem');
    expect(report?.serverId).toBe('filesystem');

    const missing = await McpServerDoctorService.inspectServer(deps, 'invalid_mcp');
    expect(missing).toBeNull();
  });

  it('reports degraded when a connected server fails its live handshake probe', async () => {
    const deps = {
      configured: [configuredEntry()],
      runtime: fakeRuntime({
        healthProbe: async () => ({
          serverId: 'filesystem',
          status: 'offline',
          latencyMs: 40,
          toolCount: 0,
          serverVersion: null,
          error: 'connection reset',
        }),
      }),
    };

    const reports = await McpServerDoctorService.inspectAll(deps);
    expect(reports[0]?.status).toBe('degraded');
    expect(reports[0]?.lastError).toBeNull();
  });

  it('keeps working without a wired runtime (manifest-only reports)', async () => {
    const deps = { configured: [configuredEntry(), configuredEntry({ id: 'disabled-remote', enabled: false, transport: 'streamable-http', command: null, url: 'https://mcp.example.com/mcp' })], runtime: null };

    const reports = await McpServerDoctorService.inspectAll(deps);
    expect(reports).toHaveLength(2);
    expect(reports.find((r) => r.serverId === 'filesystem')?.status).toBe('offline');
    const remote = reports.find((r) => r.serverId === 'disabled-remote');
    expect(remote?.enabled).toBe(false);
    expect(remote?.runtimeStatus).toBe('disabled');
    expect(remote?.endpointOrCommand).toBe('https://mcp.example.com/mcp');
  });
});
