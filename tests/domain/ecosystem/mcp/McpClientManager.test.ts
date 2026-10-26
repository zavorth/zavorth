import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import {
  McpClientManager,
  normalizeMcpToolName,
} from '../../../../src/domain/ecosystem/mcp/McpClientManager';
import { buildMcpChildEnv, type McpServerSpec } from '../../../../src/domain/ecosystem/mcp/McpTransportFactory';

/**
 * Minimal SDK transport boundary double: counts start() attempts and can be
 * configured to fail transiently, proving reconnect wiring without a live
 * MCP protocol handshake.
 */
function failingStartTransport(): { transport: Transport; startAttempts: () => number } {
  let attempts = 0;
  const transport = {
    start: async (): Promise<void> => {
      attempts += 1;
      throw new Error('transient connect failure');
    },
    close: async (): Promise<void> => {},
    send: async (): Promise<void> => {
      throw new Error('transport double never completes a protocol exchange');
    },
    onclose: null,
    onerror: null,
    onmessage: null,
  } as unknown as Transport;
  return { transport, startAttempts: () => attempts };
}

describe('McpClientManager env isolation', () => {
  it('does not pass provider secrets from the host env by default', () => {
    const env = buildMcpChildEnv(
      {
        STITCH_API_KEY: 'explicit-stitch-key',
      },
      [],
      {
        PATH: 'C:/bin',
        NODE_ENV: 'test',
        OPENAI_API_KEY: 'host-openai-secret',
        GEMINI_API_KEY: 'host-gemini-secret',
        TELEGRAM_BOT_TOKEN: 'host-telegram-secret',
      },
    );

    expect(env).toEqual({
      PATH: 'C:/bin',
      NODE_ENV: 'test',
      STITCH_API_KEY: 'explicit-stitch-key',
    });
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.TELEGRAM_BOT_TOKEN).toBeUndefined();
  });

  it('inherits only env keys explicitly allowed by the manifest', () => {
    const env = buildMcpChildEnv(
      {},
      ['HTTPS_PROXY'],
      {
        PATH: 'C:/bin',
        HTTPS_PROXY: 'http://proxy.local:8080',
        OPENAI_API_KEY: 'host-openai-secret',
      },
    );

    expect(env).toEqual({
      PATH: 'C:/bin',
      HTTPS_PROXY: 'http://proxy.local:8080',
    });
  });

  it('normalizes remote MCP tool names before exposing them to the native registry', () => {
    expect(normalizeMcpToolName('Read-File ../Secrets')).toBe('read_file_secrets');
    expect(normalizeMcpToolName('  $$$  ')).toBe('');
    expect(normalizeMcpToolName('A'.repeat(100))).toHaveLength(64);
  });
});

describe('McpClientManager transport-agnostic wiring', () => {
  it('creates the transport from the injected factory with the full server spec', async () => {
    const capturedSpecs: McpServerSpec[] = [];
    const { transport, startAttempts } = failingStartTransport();
    const spec: McpServerSpec = {
      id: 'remote-api',
      transport: 'streamable-http',
      url: 'https://mcp.example.com/mcp',
      headers: { 'X-Custom': 'yes' },
    };
    const manager = new McpClientManager(spec, {
      transportFactory: {
        create: async (received: McpServerSpec) => {
          capturedSpecs.push(received);
          return transport;
        },
      },
      reconnectPolicy: {
        enabled: false,
        initialDelayMs: 0,
        maxDelayMs: 0,
        maxAttempts: 0,
        jitterRatio: 0,
      },
    });

    await expect(manager.connect({} as never)).rejects.toThrow('transient connect failure');
    expect(startAttempts()).toBe(1);
    expect(capturedSpecs).toHaveLength(1);
    expect(capturedSpecs[0]).toMatchObject({
      id: 'remote-api',
      transport: 'streamable-http',
      url: 'https://mcp.example.com/mcp',
      headers: { 'X-Custom': 'yes' },
    });
    await manager.disconnect();
  });

  it('retries remote transport failures with the reconnect policy (backoff wiring)', async () => {
    let attempts = 0;
    const transport = {
      start: async (): Promise<void> => {
        attempts += 1;
        throw new Error('transient connect failure');
      },
      close: async (): Promise<void> => {},
      send: async (): Promise<void> => {
        throw new Error('never completes');
      },
      onclose: null,
      onerror: null,
      onmessage: null,
    } as unknown as Transport;
    const manager = new McpClientManager(
      { id: 'flaky-remote', transport: 'sse', url: 'https://mcp.example.com/sse' },
      {
        transportFactory: { create: async () => transport },
        reconnectPolicy: {
          enabled: true,
          initialDelayMs: 1,
          maxDelayMs: 2,
          maxAttempts: 2,
          jitterRatio: 0,
        },
      },
    );

    await expect(manager.connect({} as never)).rejects.toThrow('transient connect failure');
    // 1 initial attempt + maxAttempts retries = 3 starts through withMcpReconnect.
    expect(attempts).toBe(3);
  });

  it('does not auto-retry stdio transport failures (pre-F4 behavior preserved)', async () => {
    let attempts = 0;
    const transport = {
      start: async (): Promise<void> => {
        attempts += 1;
        throw new Error('child died');
      },
      close: async (): Promise<void> => {},
      send: async (): Promise<void> => {
        throw new Error('never completes');
      },
      onclose: null,
      onerror: null,
      onmessage: null,
    } as unknown as Transport;
    const manager = new McpClientManager(
      { id: 'local-stdio', command: 'npx.cmd', args: ['-y', 'server'] },
      { transportFactory: { create: async () => transport } },
    );

    await expect(manager.connect({} as never)).rejects.toThrow('child died');
    expect(attempts).toBe(1);
  });

  it('reports offline with a clear reason before the first connect', async () => {
    const manager = new McpClientManager(
      { id: 'never-started', command: 'npx.cmd', args: [] },
      { transportFactory: { create: async () => failingStartTransport().transport } },
    );

    const health = await manager.healthCheck();
    expect(health.status).toBe('offline');
    expect(health.error).toBe('never connected');
    expect(health.serverId).toBe('never-started');
    expect(health.latencyMs).toBe(0);
  });
});
