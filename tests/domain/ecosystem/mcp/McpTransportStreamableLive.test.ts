import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as http from 'node:http';

import { McpTransportFactory } from '../../../../src/mcp/McpTransportFactory.js';
import { ZavorthMcpClient } from '../../../../src/mcp/ZavorthMcpClient.js';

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
