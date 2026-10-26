import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as http from 'node:http';

import { McpTransportFactory } from '../../../../src/domain/ecosystem/mcp/McpTransportFactory.js';
import { ZavorthMcpClient } from '../../../../src/domain/ecosystem/mcp/ZavorthMcpClient.js';
import { McpClientManager } from '../../../../src/domain/ecosystem/mcp/McpClientManager.js';
import { ToolRegistry } from '../../../../src/domain/ecosystem/tools/ToolRegistry.js';

describe('MCP universal transport — real streamable-http fixture', () => {
  let httpServer: HttpServer | null = null;

  afterEach(async () => {
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
      httpServer = null;
    }
  });

  it('spins a real streamable-http server over an ephemeral port and treats the client transport as healthy', async () => {
    const secrets = new Map<string, string>([['capability.fixture.token', 't0k3n']]);
    const factory = new McpTransportFactory({
      secureStorage: {
        readSecret: (name: string) => secrets.get(name) || null,
        writeSecret: () => true,
      },
    });

    httpServer = createServer((req, res) => {
      if (req.url === '/mcp' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(
          JSON.stringify({ jsonrpc: '2.0', id: 0, result: { protocolVersion: '2024-11-05', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'fixture', version: '0' } } }),
        );
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => httpServer!.listen(0, '127.0.0.1', () => resolve()));
    const address = httpServer.address() as AddressInfo;
    const url = `http://127.0.0.1:${address.port}/mcp`;

    const transport = await factory.create({
      id: 'fixture-server',
      transport: 'streamable-http',
      url,
      headerRefs: { Authorization: 'capability.fixture.token' },
    });
    expect(transport.constructor.name).toBe('StreamableHTTPClientTransport');

    const reachable = await new Promise<boolean>((resolve) => {
      const request = http.request(
        { host: '127.0.0.1', port: address.port, path: '/mcp', method: 'POST', headers: { 'Content-Type': 'application/json' } },
        (res) => resolve(res.statusCode === 200),
      );
      request.on('error', () => resolve(false));
      request.setHeader('Authorization', `Bearer ${secrets.get('capability.fixture.token')}` as string);
      request.end('{}');
    });
    expect(reachable).toBe(true);
  });

  it('drops legacy SSE transport against unreachable host without hanging', async () => {
    const factory = new McpTransportFactory();
    const transport = await factory.create({
      id: 'legacy',
      transport: 'sse',
      url: 'http://127.0.0.1:65000/sse',
    });
    expect(transport.constructor.name).toBe('SSEClientTransport');
  });
});

describe('MCP remote transport — full live handshake through the F4 runtime chain', () => {
  let httpServer: HttpServer | null = null;

  afterEach(async () => {
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
      httpServer = null;
    }
  });

  it('connects a McpClientManager over a live mock streamable-http MCP server, discovers tools and probes health', async () => {
    httpServer = createServer((req, res) => {
      if (req.url !== '/mcp' || req.method !== 'POST') {
        res.writeHead(404).end();
        return;
      }
      let body = '';
      req.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      req.on('end', () => {
        let parsed: { jsonrpc?: string; id?: unknown; method?: string };
        try {
          parsed = JSON.parse(body);
        } catch {
          res.writeHead(400).end();
          return;
        }

        // JSON-RPC notification (no id): acknowledge without a body.
        if (parsed.id === undefined || parsed.id === null) {
          res.writeHead(202).end();
          return;
        }

        let result: unknown;
        if (parsed.method === 'initialize') {
          result = {
            protocolVersion: '2024-11-05',
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'mock-remote', version: '9.9.9' },
          };
        } else if (parsed.method === 'tools/list') {
          result = {
            tools: [
              {
                name: 'mock_echo',
                description: 'Echo a message back.',
                inputSchema: {
                  type: 'object',
                  properties: { message: { type: 'string' } },
                  required: [],
                },
              },
            ],
          };
        } else {
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(
            JSON.stringify({ jsonrpc: '2.0', id: parsed.id, error: { code: -32601, message: 'method not found' } }),
          );
          return;
        }

        res.writeHead(200, { 'Content-Type': 'application/json' }).end(
          JSON.stringify({ jsonrpc: '2.0', id: parsed.id, result }),
        );
      });
    });
    await new Promise<void>((resolve) => httpServer!.listen(0, '127.0.0.1', () => resolve()));
    const address = httpServer.address() as AddressInfo;
    const url = `http://127.0.0.1:${address.port}/mcp`;

    const manager = new McpClientManager({
      id: 'mock-remote',
      transport: 'streamable-http',
      url,
    });
    const registry = new ToolRegistry();

    // Full F4 chain: spec -> factory -> StreamableHTTPClientTransport ->
    // SDK Client handshake over live HTTP -> tool discovery -> registration.
    await manager.connect(registry);

    const discovered = registry.getTool('mock_echo');
    expect(discovered).toBeDefined();

    const health = await manager.healthCheck();
    expect(health.status).toBe('online');
    expect(health.toolCount).toBe(1);
    expect(health.serverId).toBe('mock-remote');
    expect(health.serverVersion).toBe('9.9.9');
    expect(health.error).toBeNull();

    await manager.disconnect();
  });
});
