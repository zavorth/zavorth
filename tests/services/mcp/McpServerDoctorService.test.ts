import { McpServerDoctorService } from '../../../src/services/mcp/McpServerDoctorService.js';

describe('McpServerDoctorService', () => {
  beforeEach(() => {
    McpServerDoctorService.reset();
    McpServerDoctorService.registerServer({
      serverId: 'filesystem_mcp',
      name: 'Local Filesystem MCP Server',
      transport: 'stdio',
      endpointOrCommand: `${process.execPath} -e process.exit(0)`,
      status: 'online',
      latencyMs: 1,
      protocolVersion: '2024-11-05',
      toolsCount: 4,
      tools: [
        { name: 'read_file', description: 'Read file contents', enabled: true, requiresApproval: false },
        { name: 'write_file', description: 'Write file contents', enabled: true, requiresApproval: true },
        { name: 'list_directory', description: 'List files in directory', enabled: true, requiresApproval: false },
        { name: 'move_file', description: 'Move or rename files', enabled: true, requiresApproval: true },
      ],
      checkedAt: new Date().toISOString(),
    });
    McpServerDoctorService.registerServer({
      serverId: 'postgres_mcp',
      name: 'PostgreSQL Database MCP Server',
      transport: 'stdio',
      endpointOrCommand: `${process.execPath} -e process.exit(0)`,
      status: 'online',
      latencyMs: 2,
      protocolVersion: '2024-11-05',
      toolsCount: 3,
      tools: [
        { name: 'query_db', description: 'Run read-only SQL queries', enabled: true, requiresApproval: false },
        { name: 'list_tables', description: 'List database tables and schemas', enabled: true, requiresApproval: false },
        { name: 'mutate_db', description: 'Run INSERT/UPDATE/DELETE queries', enabled: false, requiresApproval: true },
      ],
      checkedAt: new Date().toISOString(),
    });
  });

  afterEach(() => {
    McpServerDoctorService.reset();
  });

  it('should inspect all registered MCP servers', async () => {
    const servers = await McpServerDoctorService.inspectAll();
    expect(servers.length).toBeGreaterThanOrEqual(2);

    const serverIds = servers.map((s) => s.serverId);
    expect(serverIds).toContain('filesystem_mcp');
    expect(serverIds).toContain('postgres_mcp');
  });

  it('should ping a specific MCP server and measure latency', async () => {
    const report = await McpServerDoctorService.pingServer('filesystem_mcp');
    expect(report).not.toBeNull();
    expect(report?.status).toBe('online');
    expect(report?.latencyMs).toBeGreaterThanOrEqual(0);
    expect(report?.toolsCount).toBe(4);

    const nonExistent = await McpServerDoctorService.pingServer('invalid_mcp');
    expect(nonExistent).toBeNull();
  });

  it('should toggle an MCP tool enabled state', () => {
    const success = McpServerDoctorService.toggleTool('filesystem_mcp', 'write_file', false);
    expect(success).toBe(true);

    const failed = McpServerDoctorService.toggleTool('filesystem_mcp', 'non_existent_tool', true);
    expect(failed).toBe(false);
  });
});
