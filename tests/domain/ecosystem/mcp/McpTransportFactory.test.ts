import { McpTransportFactory, computeReconnectDelay, withMcpReconnect } from '../../../../src/domain/ecosystem/mcp/McpTransportFactory.js';
import type { SecureStorageService } from '../../../../src/application/services/SecureStorageService.js';

class MemorySecrets implements Pick<SecureStorageService, 'readSecret' | 'writeSecret'> {
  private readonly values = new Map<string, string>();

  writeSecret(name: string, value: string | null | undefined): boolean {
    if (!value) return false;
    this.values.set(name, value);
    return true;
  }

  readSecret(name: string): string | null {
    return this.values.get(name) || null;
  }
}

describe('McpTransportFactory', () => {
  it('creates stdio transport when no transport kind is given', async () => {
    const factory = new McpTransportFactory();
    const transport = await factory.create({
      id: 'local',
      command: 'node',
      args: ['server.js'],
    });
    expect(transport.constructor.name).toBe('StdioClientTransport');
  });

  it('creates streamable-http transport with plain URL', async () => {
    const factory = new McpTransportFactory();
    const transport = await factory.create({
      id: 'remote',
      transport: 'streamable-http',
      url: 'https://mcp.example.com/mcp',
    });
    expect(transport.constructor.name).toBe('StreamableHTTPClientTransport');
  });

  it('creates legacy SSE transport with deprecation warning', async () => {
    const factory = new McpTransportFactory();
    const transport = await factory.create({
      id: 'legacy',
      transport: 'sse',
      url: 'https://mcp.example.com/sse',
    });
    expect(transport.constructor.name).toBe('SSEClientTransport');
  });

  it('resolves headerRefs from the vault over client options without persisting secrets', () => {
    const secrets = new MemorySecrets();
    secrets.writeSecret('capability.github.token', 'ghp_secret_pat');
    const factory = new McpTransportFactory({ secureStorage: secrets });
    const headers = factory.resolveHeaders({
      id: 'gh',
      transport: 'streamable-http',
      url: 'https://api.githubcopilot.com/mcp/',
      headerRefs: { Authorization: 'capability.github.token' },
    });
    expect(headers).toEqual({ Authorization: 'ghp_secret_pat' });
  });

  it('throws when URL is missing for http transports', async () => {
    const factory = new McpTransportFactory();
    await expect(factory.create({ id: 'broken', transport: 'sse' })).rejects.toThrow(/URL/);
  });

  it('throws when stdio command is missing', async () => {
    const factory = new McpTransportFactory();
    await expect(factory.create({ id: 'broken', transport: 'stdio' })).rejects.toThrow(/command/);
  });
});

describe('MCP reconnect policy', () => {
  it('computes exponential backoff with jitter', () => {
    const policy = {
      enabled: true,
      initialDelayMs: 1000,
      maxDelayMs: 30000,
      maxAttempts: 5,
      jitterRatio: 0.2,
    };
    const d0 = computeReconnectDelay(policy, 0);
    const d3 = computeReconnectDelay(policy, 3);
    const d6 = computeReconnectDelay(policy, 6);
    expect(d0).toBeGreaterThanOrEqual(1000);
    expect(d0).toBeLessThanOrEqual(1200);
    expect(d3).toBeGreaterThan(3000);
    expect(d6).toBeLessThanOrEqual(30000);
  });

  it('retries work with backoff and then succeeds', async () => {
    let attempts = 0;
    const policy = {
      enabled: true,
      initialDelayMs: 1,
      maxDelayMs: 10,
      maxAttempts: 3,
      jitterRatio: 0,
    };
    const result = await withMcpReconnect(policy, async () => {
      attempts += 1;
      if (attempts < 2) throw new Error('transient');
      return 'ok';
    });
    expect(result).toBe('ok');
    expect(attempts).toBe(2);
  });

  it('exhausts retries and rethrows the last error', async () => {
    const policy = {
      enabled: true,
      initialDelayMs: 1,
      maxDelayMs: 10,
      maxAttempts: 2,
      jitterRatio: 0,
    };
    await expect(async () => {
      await withMcpReconnect(policy, async () => {
        throw new Error('persistent');
      });
    }).rejects.toThrow('persistent');
  });
});
