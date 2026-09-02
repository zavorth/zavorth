import { describe, it, expect, afterAll } from 'vitest';
import http from 'node:http';
import { McpTransportProbe } from '../../../src/infrastructure/external-agents/McpTransportProbe.js';
import type { TransportProbeRequest } from '../../../src/domain/external-agents/TransportProbeResult.js';

function requestFor(overrides: Partial<TransportProbeRequest> = {}): TransportProbeRequest {
  return { kind: 'mcp', command: null, args: null, endpoint: null, cwd: null, ...overrides };
}

let server: http.Server | null = null;

async function startServer(handler: (req: http.IncomingMessage, res: http.ServerResponse) => void): Promise<string> {
  server = http.createServer(handler);
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('test server failed to bind');
  }
  return `http://127.0.0.1:${address.port}`;
}

afterAll(async () => {
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
});

describe('McpTransportProbe', () => {
  const probe = new McpTransportProbe();

  it('is unavailable when no endpoint is declared', async () => {
    const detail = await probe.probe(requestFor({ endpoint: null }));
    expect(detail.kind).toBe('mcp');
    expect(detail.status).toBe('unavailable');
  });

  it('is unavailable for a malformed URL', async () => {
    const detail = await probe.probe(requestFor({ endpoint: '::not-a-url::' }));
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('Invalid endpoint URL');
  });

  it('is ok when the endpoint answers a valid JSON-RPC initialize result', async () => {
    const url = await startServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => { body += chunk.toString('utf8'); });
      req.on('end', () => {
        const parsed = JSON.parse(body) as { id?: string };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          jsonrpc: '2.0',
          id: parsed.id ?? null,
          result: {
            protocolVersion: '2025-06-18',
            serverInfo: { name: 'mcp-test', version: '0.1.0' },
          },
        }));
      });
    });
    const detail = await probe.probe(requestFor({ endpoint: url }));
    expect(detail.status).toBe('ok');
    expect(detail.metadata.serverName).toBe('mcp-test');
    expect(detail.metadata.protocolVersion).toBe('2025-06-18');
  });

  it('is ok with SSE-framed JSON lines', async () => {
    const url = await startServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => { body += chunk.toString('utf8'); });
      req.on('end', () => {
        const parsed = JSON.parse(body) as { id?: string };
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: parsed.id ?? null, result: {} })}\n\n`);
      });
    });
    const detail = await probe.probe(requestFor({ endpoint: url }));
    expect(detail.status).toBe('ok');
  });

  it('is degraded when initialize returns a JSON-RPC error', async () => {
    const url = await startServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => { body += chunk.toString('utf8'); });
      req.on('end', () => {
        const parsed = JSON.parse(body) as { id?: string };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id: parsed.id ?? null, error: { code: -32601, message: 'method not found' } }));
      });
    });
    const detail = await probe.probe(requestFor({ endpoint: url }));
    expect(detail.status).toBe('degraded');
    expect(detail.error).toContain('method not found');
  });

  it('is degraded on 401', async () => {
    const url = await startServer((_req, res) => {
      res.writeHead(401);
      res.end('unauthorized');
    });
    const detail = await probe.probe(requestFor({ endpoint: url }));
    expect(detail.status).toBe('degraded');
    expect(detail.metadata.httpStatus).toBe('401');
  });

  it('is degraded on 200 with non-JSON body', async () => {
    const url = await startServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html>hello</html>');
    });
    const detail = await probe.probe(requestFor({ endpoint: url }));
    expect(detail.status).toBe('degraded');
    expect(detail.error).toContain('not with a JSON-RPC response');
  });
});
