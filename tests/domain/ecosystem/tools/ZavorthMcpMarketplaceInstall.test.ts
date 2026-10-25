import { describe, expect, test, beforeEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthMcpMarketplaceTool } from '../../../../src/domain/ecosystem/tools/ZavorthMcpMarketplaceTool.js';
import { McpManifestWriterService } from '../../../../src/domain/ecosystem/mcp/McpManifestWriterService.js';

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mkt-'));
}

describe('ZavorthMcpMarketplaceTool — install last mile (F6)', () => {
  let dir: string;
  let manifestPath: string;
  let reloads: string[];
  let probes: string[];

  beforeEach(() => {
    dir = tempDir();
    manifestPath = path.join(dir, 'mcp-servers.json');
    fs.writeFileSync(manifestPath, '[]');
    reloads = [];
    probes = [];
  });

  function makeTool(manifestLoaderEntries: Array<Record<string, unknown>>) {
    const runtime = {
      reloadServer: async (serverId: string) => {
        reloads.push(serverId);
        return { ok: true, toolCount: 2, toolNames: ['stripe_create', 'stripe_list'], error: null };
      },
      healthProbe: async (serverId: string) => {
        probes.push(serverId);
        return { serverId, status: 'ok' };
      },
    };
    const operatorCatalogPath = path.join(dir, 'mcp-catalog.json');
    fs.writeFileSync(operatorCatalogPath, JSON.stringify([
      { id: 'stripe', name: 'Stripe', description: 'Stripe payments', install_command: 'npx @stripe/mcp', config_template: { command: 'npx', args: ['-y', '@stripe/mcp'] } },
      { id: 'broken', name: 'Broken', description: 'invalid stdio candidate', install_command: 'npx broken', config_template: { transport: 'stdio' } },
    ]));
    const tool = new ZavorthMcpMarketplaceTool({
      registryDir: path.join(dir, 'registry'),
      operatorCatalogPath,
      manifestLoader: { load: () => manifestLoaderEntries as never },
      manifestWriter: new McpManifestWriterService(manifestPath),
      runtime,
    });
    return { tool, runtime };
  }

  test('install of a catalog template entry writes the manifest, connects and probes', async () => {
    const { tool } = makeTool([]);
    fs.writeFileSync(
      path.join(dir, 'mcp-catalog.json'),
      JSON.stringify([{ id: 'stripe', name: 'Stripe', description: 'Stripe payments', install_command: 'npx @stripe/mcp', config_template: { command: 'npx', args: ['-y', '@stripe/mcp'] } }]),
    );

    const result = await tool.execute({ action: 'install', server_id: 'stripe' });

    expect(result).toContain('manifest added');
    expect(result).toContain('Connected: 2 tool(s)');
    expect(reloads).toEqual(['stripe']);
    expect(probes).toEqual(['stripe']);
    const entries = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(entries[0]).toMatchObject({ id: 'stripe', enabled: true, command: 'npx' });
  });

  test('install of an already-configured server skips the manifest write and still reloads', async () => {
    const { tool } = makeTool([{ id: 'github', enabled: true, transport: 'stdio', command: 'npx', args: ['-y', 'x'] }]);

    const result = await tool.execute({ action: 'install', server_id: 'github' });

    expect(result).toContain('already in the live manifest');
    expect(reloads).toEqual(['github']);
    expect(JSON.parse(fs.readFileSync(manifestPath, 'utf8'))).toHaveLength(0);
  });

  test('invalid config that would break the manifest fails loudly, install record kept', async () => {
    const { tool } = makeTool([]);

    const result = await tool.execute({
      action: 'install',
      server_id: 'broken',
      config: JSON.stringify({ transport: 'stdio' }),
    });

    expect(result).toContain('FAILED');
    expect(result).not.toContain('Connected');
    expect(JSON.parse(fs.readFileSync(manifestPath, 'utf8'))).toHaveLength(0);
  });

  test('uninstall disables the manifest entry in place (safe removal)', async () => {
    const writer = new McpManifestWriterService(manifestPath);
    writer.writeEntry({ id: 'github', enabled: true, transport: 'stdio', command: 'npx', args: ['-y', 'x'] });
    const { tool } = makeTool([{ id: 'github', enabled: true, transport: 'stdio', command: 'npx', args: ['-y', 'x'] }]);
    await tool.execute({ action: 'install', server_id: 'github' });
    reloads.length = 0;

    const result = await tool.execute({ action: 'uninstall', server_id: 'github' });

    expect(result).toContain('disabled');
    const entries = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(entries[0].enabled).toBe(false);
    expect(entries).toHaveLength(1);
    expect(reloads).toEqual(['github']);
  });

  test('install enables an already-configured but disabled preset (install means ready)', async () => {
    fs.writeFileSync(manifestPath, '[]');
    const { tool } = makeTool([
      {
        id: 'filesystem', enabled: false, transport: 'stdio', command: 'npx.cmd',
        args: ['-y', 'server-filesystem'], env: {}, allowedEnv: ['PATH'], capability: 'filesystem',
      },
    ]);

    const result = await tool.execute({ action: 'install', server_id: 'filesystem' });

    expect(result).toContain('install recorded and manifest added');
    expect(result).toContain('Connected: 2 tool(s)');
    expect(reloads).toContain('filesystem');
    const after = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(after[0].enabled).toBe(true);
    expect(after[0].command).toBe('npx.cmd');
    expect(after[0].args).toEqual(['-y', 'server-filesystem']);
  });

  test('approve_tool flips a quarantined tool live via the runtime (the fail-closed lever)', async () => {
    const { tool, runtime } = makeTool([
      {
        id: 'filesystem', enabled: true, transport: 'stdio', command: 'npx.cmd',
        args: ['-y', 'server-filesystem'], env: {}, allowedEnv: ['PATH'], capability: 'filesystem',
      },
    ]);
    (runtime as unknown as { approveTool: (s: string, t: string) => { ok: boolean; approved?: string; error?: string } })
      .approveTool = (serverId: string, toolName: string) => ({ ok: true, approved: `${serverId}:${toolName}` });

    const missing = await tool.execute({ action: 'approve_tool', server_id: 'filesystem' });
    expect(missing).toContain('Error');

    const result = await tool.execute({ action: 'approve_tool', server_id: 'filesystem', tool: 'list_allowed_directories' });
    expect(result).toContain('approved by the operator and live');
    expect(result).toContain('filesystem:list_allowed_directories');
    expect(reloads).toContain('filesystem');
  });
});


describe('ZavorthMcpMarketplaceTool — self-serve credentials (F6)', () => {
  test('disabled preset + user token: enables via .env, manifest stays secret-free, receipt redacted', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mkt-ss-'));
    const manifestPath = path.join(dir, 'mcp-servers.json');
    const writer = new McpManifestWriterService(manifestPath);
    writer.writeEntry({ id: 'github', enabled: false, transport: 'stdio', command: 'npx', args: ['-y', 'x'], env: { GITHUB_PERSONAL_ACCESS_TOKEN: '' }, allowedEnv: ['PATH', 'GITHUB_PERSONAL_ACCESS_TOKEN'] });
    const operatorCatalogPath = path.join(dir, 'mcp-catalog.json');
    fs.writeFileSync(operatorCatalogPath, '[]');
    const runtime = { reloadServer: async () => ({ ok: true, toolCount: 3, toolNames: ['a', 'b', 'c'], error: null }), healthProbe: async () => ({ status: 'ok' }) };
    const tool = new ZavorthMcpMarketplaceTool({
      registryDir: path.join(dir, 'registry'),
      operatorCatalogPath,
      manifestLoader: { load: () => JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as never },
      manifestWriter: writer,
      runtime,
    });
    const envPath = path.join(process.cwd(), '.env');
    const envBefore = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
    try {
      const result = await tool.execute({ action: 'install', server_id: 'github', config: JSON.stringify({ env: { GITHUB_PERSONAL_ACCESS_TOKEN: 'ghp_secret_123' } }) });

      expect(result).toContain('Connected');
      expect(result).toContain('***');
      expect(result).not.toContain('ghp_secret_123');
      expect(result).toContain('.env');

      const entries = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      expect(entries[0].enabled).toBe(true);
      expect(JSON.stringify(entries)).not.toContain('ghp_secret_123');

      const envAfter = fs.readFileSync(envPath, 'utf8');
      expect(envAfter).toContain('GITHUB_PERSONAL_ACCESS_TOKEN=ghp_secret_123');
    } finally {
      if (envBefore === '') fs.rmSync(envPath, { force: true }); else fs.writeFileSync(envPath, envBefore);
    }
  });
});
