import fs from 'fs';
import os from 'os';
import path from 'path';
import { McpManifestLoader } from '../../../../src/domain/ecosystem/mcp/McpManifest';

function writeManifest(entries: unknown[]): string {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mcp-manifest-'));
  const manifestPath = path.join(tempDir, 'mcp-servers.json');
  fs.writeFileSync(manifestPath, JSON.stringify(entries, null, 2), 'utf8');
  return manifestPath;
}

describe('McpManifestLoader', () => {
  it('resolves placeholders from the manifest file', () => {
    const manifestPath = writeManifest([
      {
        id: 'filesystem',
        enabled: true,
        command: '${npxCommand}',
        args: ['-y', '@modelcontextprotocol/server-filesystem', '${workspaceRoot}'],
        env: {
          ZAVORTH_TARGET: '${defaultWorkspace}',
          OPTIONAL_ENV: '${env:ZAVORTH_TEST_ENV}',
        },
        allowedEnv: ['PATH', ' ZAVORTH_MCP_TEST_ALLOWED ', ''],
      },
    ]);

    process.env.ZAVORTH_TEST_ENV = 'from-env';

    const loader = new McpManifestLoader(manifestPath, {
      npxCommand: 'npx.cmd',
      workspaceRoot: 'C:/workspace-root',
      defaultWorkspace: 'C:/project',
      projectRoot: 'C:/project',
      nodeCommand: 'node.exe',
    });

    const servers = loader.loadEnabled();

    expect(servers).toEqual([
      {
        id: 'filesystem',
        enabled: true,
        transport: 'stdio',
        command: 'npx.cmd',
        args: ['-y', '@modelcontextprotocol/server-filesystem', 'C:/workspace-root'],
        env: {
          ZAVORTH_TARGET: 'C:/project',
          OPTIONAL_ENV: 'from-env',
        },
        allowedEnv: ['PATH', 'ZAVORTH_MCP_TEST_ALLOWED'],
        url: null,
        headers: {},
        headerRefs: {},
        capability: undefined,
      },
    ]);
  });

  it('resolves remote transports with url, headers, header refs and oauth', () => {
    const manifestPath = writeManifest([
      {
        id: 'remote-api',
        enabled: true,
        transport: 'streamable-http',
        url: 'https://mcp.example.com/${env:ZAVORTH_MCP_TEST_HOST}/mcp',
        headers: { 'X-Custom': 'custom-${defaultWorkspace}' },
        headerRefs: { Authorization: 'vault://mcp-remote-token' },
        oauth: {
          tokenPath: '.zavorth/tokens/remote-api.json',
          clientId: 'client-1',
          tokenEndpoint: 'https://auth.example.com/token',
          scopes: ['mcp:read'],
        },
      },
    ]);

    process.env.ZAVORTH_MCP_TEST_HOST = 'api.internal';

    const loader = new McpManifestLoader(manifestPath, {
      npxCommand: 'npx.cmd',
      workspaceRoot: 'C:/workspace-root',
      defaultWorkspace: 'C:/project',
      projectRoot: 'C:/project',
      nodeCommand: 'node.exe',
    });

    const [server] = loader.loadEnabled();
    expect(server).toEqual(
      expect.objectContaining({
        id: 'remote-api',
        transport: 'streamable-http',
        command: null,
        url: 'https://mcp.example.com/api.internal/mcp',
        headers: { 'X-Custom': 'custom-C:/project' },
        headerRefs: { Authorization: 'vault://mcp-remote-token' },
        oauth: {
          tokenPath: '.zavorth/tokens/remote-api.json',
          clientId: 'client-1',
          tokenEndpoint: 'https://auth.example.com/token',
          scopes: ['mcp:read'],
        },
      }),
    );
  });

  it('fails loud when a stdio entry has no command', () => {
    const manifestPath = writeManifest([{ id: 'broken', transport: 'stdio' }]);
    const loader = new McpManifestLoader(manifestPath, { npxCommand: 'npx.cmd' });
    expect(() => loader.load()).toThrow('requires "command"');
  });

  it('fails loud when a remote entry has no url', () => {
    const manifestPath = writeManifest([{ id: 'broken-remote', transport: 'sse' }]);
    const loader = new McpManifestLoader(manifestPath, { npxCommand: 'npx.cmd' });
    expect(() => loader.load()).toThrow('requires "url"');
  });

  it('keeps the bundled MCP manifest wired to registry-backed candidates without enabling them by default', () => {
    const manifestPath = path.resolve('config/mcp-servers.json');
    const loader = new McpManifestLoader(manifestPath, {
      npxCommand: 'npx.cmd',
      workspaceRoot: 'C:/workspace-root',
      defaultWorkspace: 'C:/project',
      projectRoot: 'C:/project',
      nodeCommand: 'node.exe',
    });

    const servers = loader.load();
    const byId = new Map(servers.map((server) => [server.id, server]));

    expect(Array.from(byId.keys()).sort()).toEqual([
      'filesystem',
      'gdrive',
      'github',
      'gmail',
      'playwright',
      'reasoning',
      'slack',
      'stripe',
    ]);
    expect(servers.every((server) => server.enabled === false)).toBe(true);
    // Every candidate declares an explicit allowlist of env var NAMES - never
    // a wildcard and never a value. Provider-backed candidates may name the
    // credential their own server needs, but they stay disabled by default.
    expect(
      servers.every((server) =>
        server.allowedEnv.every((name) => /^[A-Z][A-Z0-9_]*$/.test(name)),
      ),
    ).toBe(true);
    expect(byId.get('filesystem')?.allowedEnv).toEqual(['PATH']);
    expect(byId.get('reasoning')?.allowedEnv).toEqual(['PATH']);
    expect(byId.get('playwright')?.allowedEnv).toEqual(['PATH']);
    // Portability is a property of the SHIPPED manifest, not of the resolved
    // args: placeholders are substituted with real paths at load time.
    const rawManifest = fs.readFileSync(manifestPath, 'utf8');
    expect(rawManifest).not.toMatch(/[A-Za-z]:[\\/]/);
    expect(servers.every((server) => !Object.keys(server.env).some((key) => /token|secret|key|password/i.test(key)))).toBe(true);
    expect(byId.get('filesystem')).toEqual(
      expect.objectContaining({
        transport: 'stdio',
        command: 'npx.cmd',
        args: ['-y', '@modelcontextprotocol/server-filesystem', 'C:/workspace-root'],
        capability: 'filesystem',
      }),
    );
    expect(byId.get('reasoning')).toEqual(
      expect.objectContaining({
        command: 'npx.cmd',
        capability: 'reasoning',
      }),
    );
    expect(byId.get('playwright')).toEqual(
      expect.objectContaining({
        command: 'npx.cmd',
        capability: 'browser',
      }),
    );
  });
});
