import { describe, it, expect, afterAll } from 'vitest';
import http from 'node:http';
import { HttpTransportProbe } from '../../../src/infrastructure/external-agents/HttpTransportProbe.js';
import type { TransportProbeRequest } from '../../../src/domain/external-agents/TransportProbeResult.js';

function requestFor(overrides: Partial<TransportProbeRequest> = {}): TransportProbeRequest {
  return { kind: 'http', command: null, args: null, endpoint: null, cwd: null, ...overrides };
}

let server: http.Server | null = null;
let serverUrl = '';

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

describe('HttpTransportProbe', () => {
  const probe = new HttpTransportProbe();

  it('is unavailable when no endpoint is declared', async () => {
    const detail = await probe.probe(requestFor({ endpoint: null }));
    expect(detail.kind).toBe('http');
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('No endpoint declared');
  });

  it('is unavailable for a malformed endpoint URL', async () => {
    const detail = await probe.probe(requestFor({ endpoint: 'not a url' }));
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('Invalid endpoint URL');
  });

  it('is unavailable for a non-http protocol', async () => {
    const detail = await probe.probe(requestFor({ endpoint: 'ftp://example.com' }));
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('Endpoint must be http(s)');
  });

  it('is unavailable when the connection is refused (dead process)', async () => {
    const detail = await probe.probe(requestFor({ endpoint: 'http://127.0.0.1:1/health' }), 2_000);
    expect(detail.status).toBe('unavailable');
  }, 15_000);

  it('is ok when the endpoint answers 200', async () => {
    serverUrl = await startServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"data":[{"id":"m1"},{"id":"m2"}]}');
    });
    const detail = await probe.probe(requestFor({ endpoint: serverUrl }));
    expect(detail.status).toBe('ok');
    expect(detail.metadata.httpStatus).toBe('200');
    expect(detail.metadata.modelCount).toBe('2');
  });

  it('is degraded on 401 (credential issue)', async () => {
    serverUrl = await startServer((_req, res) => {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end('{"error":"unauthorized"}');
    });
    const detail = await probe.probe(requestFor({ endpoint: serverUrl }));
    expect(detail.status).toBe('degraded');
    expect(detail.metadata.httpStatus).toBe('401');
  });

  it('is unavailable on 500', async () => {
    serverUrl = await startServer((_req, res) => {
      res.writeHead(500);
      res.end('boom');
    });
    const detail = await probe.probe(requestFor({ endpoint: serverUrl }));
    expect(detail.status).toBe('unavailable');
    expect(detail.metadata.httpStatus).toBe('500');
  });

  it('is unavailable on timeout when the server hangs', async () => {
    serverUrl = await startServer((_req, res) => {
      // never respond
      void _req;
      void res;
    });
    const detail = await probe.probe(requestFor({ endpoint: serverUrl }), 1_000);
    expect(detail.status).toBe('unavailable');
    expect(detail.error).toContain('timed out');
  }, 15_000);
});
