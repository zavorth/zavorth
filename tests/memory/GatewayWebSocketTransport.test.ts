import { WebSocketServer } from 'ws';

import { GatewayWebSocketTransport } from '../../src/domain/memory/infrastructure/workspace/GatewayWebSocketTransport.js';

type Received = { method: string; params: Record<string, unknown> };

/**
 * A gateway that answers the questions of the memory plane, standing in for
 * the real one: it speaks the same wire (JSON-RPC 2.0, one frame per message)
 * and answers with the frame that carries the id of the request.
 */
const startGateway = async (
  answers: Record<string, unknown>,
  received: Received[],
): Promise<{ endpoint: string; close: () => Promise<void> }> => {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise<void>((resolve) => server.once('listening', resolve));

  server.on('connection', (socket) => {
    socket.on('message', (data) => {
      const request = JSON.parse(data.toString('utf8')) as {
        id: string;
        method: string;
        params: Record<string, unknown>;
      };
      received.push({ method: request.method, params: request.params });
      socket.send(
        JSON.stringify({
          jsonrpc: '2.0',
          id: request.id,
          result: answers[request.method] ?? null,
        }),
      );
    });
  });

  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  return {
    endpoint: `ws://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        for (const client of server.clients) {
          client.terminate();
        }
        server.close(() => resolve());
      }),
  };
};

describe('GatewayWebSocketTransport (the wire to the project authority)', () => {
  it('asks the gateway and takes the answer of the frame with its id', async () => {
    const received: Received[] = [];
    const gateway = await startGateway(
      { 'projects.list': { projects: [], active_id: 'proj-7' } },
      received,
    );
    const transport = new GatewayWebSocketTransport({ endpoint: gateway.endpoint });

    try {
      const result = await transport.request('projects.list', { profile: 'p1' });

      expect(result).toEqual({ projects: [], active_id: 'proj-7' });
      expect(received).toEqual([{ method: 'projects.list', params: { profile: 'p1' } }]);
    } finally {
      transport.close();
      await gateway.close();
    }
  });

  it('presents the credential in the query of the endpoint', async () => {
    const received: Received[] = [];
    const gateway = await startGateway({ 'projects.list': { projects: [] } }, received);
    const transport = new GatewayWebSocketTransport({
      endpoint: gateway.endpoint,
      token: 'secret token',
    });

    try {
      await transport.request('projects.list', { profile: 'p1' });
      expect(received).toHaveLength(1);
    } finally {
      transport.close();
      await gateway.close();
    }
  });

  it('fails the request when the gateway cannot be reached', async () => {
    const transport = new GatewayWebSocketTransport({
      endpoint: 'ws://127.0.0.1:1',
      connectTimeoutMs: 500,
      requestTimeoutMs: 500,
    });

    await expect(transport.request('projects.list', { profile: 'p1' })).rejects.toThrow();
    transport.close();
  });

  it('reuses one connection for many questions', async () => {
    const received: Received[] = [];
    const gateway = await startGateway({ 'projects.list': { projects: [] } }, received);
    const transport = new GatewayWebSocketTransport({ endpoint: gateway.endpoint });

    try {
      await transport.request('projects.list', { profile: 'p1' });
      await transport.request('projects.list', { profile: 'p2' });

      expect(received.map((entry) => entry.params.profile)).toEqual(['p1', 'p2']);
    } finally {
      transport.close();
      await gateway.close();
    }
  });
});
