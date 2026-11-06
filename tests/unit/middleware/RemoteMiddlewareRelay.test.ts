import { createHash } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createMiddlewareBudget, type MiddlewareContext, type MiddlewareEvent, type MiddlewareHandler } from '../../../src/domain/ecosystem/application/contracts/ZavorthMiddlewareChainContract.js';
import { RemoteRelayConfigError, ZAVORTH_DISTRIBUTED_INTERCEPTOR_CONTRACT_VERSION, type RemoteRelayDecisionReceipt } from '../../../src/domain/ecosystem/application/contracts/ZavorthDistributedInterceptorContract.js';
import { RemoteMiddlewareRelay } from '../../../src/shared/infrastructure/middleware/RemoteMiddlewareRelay.js';
import { ZavorthMiddlewareChainService } from '../../../src/application/middleware/ZavorthMiddlewareChainService.js';

type CapturedRequest = {
  headers: Record<string, string | string[] | undefined>;
  body: Record<string, unknown>;
};

type MockRelayServer = {
  url: string;
  requests: CapturedRequest[];
  close: () => Promise<void>;
};

async function startMockRelayServer(
  responder: (captured: CapturedRequest, res: http.ServerResponse) => void | Promise<void>,
): Promise<MockRelayServer> {
  const requests: CapturedRequest[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const captured: CapturedRequest = {
        headers: req.headers,
        body: raw ? (JSON.parse(raw) as Record<string, unknown>) : {},
      };
      requests.push(captured);
      void responder(captured, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

const buildContext = (totalMs: number): MiddlewareContext => ({
  sessionId: 'session-relay-1',
  userId: 'user-1',
  tier: 'admin',
  budget: createMiddlewareBudget(totalMs),
});

const buildEvent = (payload: Record<string, unknown> = { command: 'ls' }): MiddlewareEvent<unknown> => ({
  stage: 'pre_tool_call',
  payload,
});

describe('RemoteMiddlewareRelay', () => {
  const openServers: MockRelayServer[] = [];
  const createdRelays: RemoteMiddlewareRelay[] = [];

  afterEach(async () => {
    createdRelays.splice(0).forEach((relay) => relay.dispose());
    await Promise.all(openServers.splice(0).map((server) => server.close()));
  });

  const trackServer = (server: MockRelayServer): MockRelayServer => {
    openServers.push(server);
    return server;
  };

  const makeRelay = (config: ConstructorParameters<typeof RemoteMiddlewareRelay>[0]): RemoteMiddlewareRelay => {
    const relay = new RemoteMiddlewareRelay(config);
    createdRelays.push(relay);
    return relay;
  };

  it('serializes the chain event and maps an allow decision to continue', async () => {
    const server = trackServer(
      await startMockRelayServer((_captured, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ kind: 'allow' }));
      }),
    );
    const ctx = buildContext(5_000);
    const relay = makeRelay({ endpointUrl: server.url });

    const result = await relay.dispatch({ event: buildEvent({ command: 'ls' }), ctx });

    expect(result.kind).toBe('continue');
    expect(server.requests).toHaveLength(1);
    expect(server.requests[0].body).toMatchObject({
      contractVersion: ZAVORTH_DISTRIBUTED_INTERCEPTOR_CONTRACT_VERSION,
      stage: 'pre_tool_call',
      payload: { command: 'ls' },
      sessionId: 'session-relay-1',
      deadlineMs: ctx.budget.deadlineMs,
    });
    expect(server.requests[0].headers['x-zavorth-relay']).toBe(ZAVORTH_DISTRIBUTED_INTERCEPTOR_CONTRACT_VERSION);
  });

  it('maps a deny decision to a typed deny with the remote reason', async () => {
    const server = trackServer(
      await startMockRelayServer((_captured, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ kind: 'deny', reason: 'fleet policy: command not allowed' }));
      }),
    );
    const relay = makeRelay({ endpointUrl: server.url });

    const result = await relay.dispatch({ event: buildEvent(), ctx: buildContext(5_000) });

    expect(result.kind).toBe('deny');
    expect((result as { reason: string }).reason).toBe('fleet policy: command not allowed');
  });

  it('sends the bearer token header only when a token is configured', async () => {
    const server = trackServer(
      await startMockRelayServer((_captured, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ kind: 'allow' }));
      }),
    );

    const withToken = makeRelay({ endpointUrl: server.url, bearerToken: 'fleet-secret-1' });
    await withToken.dispatch({ event: buildEvent(), ctx: buildContext(5_000) });
    expect(server.requests[0].headers['authorization']).toBe('Bearer fleet-secret-1');

    const withoutToken = makeRelay({ endpointUrl: server.url });
    await withoutToken.dispatch({ event: buildEvent(), ctx: buildContext(5_000) });
    expect(server.requests[1].headers['authorization']).toBeUndefined();
  });

  it('fails closed on pre_tool_call when the remote node exceeds the remaining budget', async () => {
    const server = trackServer(
      await startMockRelayServer((_captured, res) => {
        setTimeout(() => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ kind: 'allow' }));
        }, 400);
      }),
    );
    const relay = makeRelay({ endpointUrl: server.url });

    const startedAt = Date.now();
    const result = await relay.dispatch({ event: buildEvent(), ctx: buildContext(90) });
    const elapsedMs = Date.now() - startedAt;

    expect(result.kind).toBe('deny');
    expect((result as { reason: string }).reason).toContain('timeout');
    expect((result as { reason: string }).reason).toContain('fails closed');
    expect(elapsedMs).toBeLessThan(350);
  });

  it('fails soft on render when the remote node exceeds the remaining budget', async () => {
    const server = trackServer(
      await startMockRelayServer((_captured, res) => {
        setTimeout(() => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ kind: 'allow' }));
        }, 400);
      }),
    );
    const relay = makeRelay({ endpointUrl: server.url });

    const result = await relay.dispatch({
      event: { stage: 'render', payload: {} },
      ctx: buildContext(90),
    });

    expect(result.kind).toBe('continue');
  });

  it('respects maxRequestMs cap even when the chain budget is large', async () => {
    const server = trackServer(
      await startMockRelayServer((_captured, res) => {
        setTimeout(() => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ kind: 'allow' }));
        }, 400);
      }),
    );
    const relay = makeRelay({ endpointUrl: server.url, maxRequestMs: 70 });

    const startedAt = Date.now();
    const result = await relay.dispatch({ event: buildEvent(), ctx: buildContext(10_000) });
    const elapsedMs = Date.now() - startedAt;

    expect(result.kind).toBe('deny');
    expect((result as { reason: string }).reason).toContain('timeout');
    expect(elapsedMs).toBeLessThan(350);
  });

  it('fails closed on pre_tool_call when the remote node is unreachable', async () => {
    const deadServer = await startMockRelayServer(() => {});
    const deadUrl = deadServer.url;
    await deadServer.close();

    const relay = makeRelay({ endpointUrl: deadUrl });

    const result = await relay.dispatch({ event: buildEvent(), ctx: buildContext(1_000) });

    expect(result.kind).toBe('deny');
    expect((result as { reason: string }).reason).toContain('fails closed');
  });

  it('treats a malformed remote decision as a transport failure under stage policy', async () => {
    const server = trackServer(
      await startMockRelayServer((_captured, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ kind: 'maybe', vibe: 'unsure' }));
      }),
    );
    const relay = makeRelay({ endpointUrl: server.url });

    const denyResult = await relay.dispatch({ event: buildEvent(), ctx: buildContext(1_000) });
    expect(denyResult.kind).toBe('deny');
    expect((denyResult as { reason: string }).reason).toContain('malformed-response');

    const softResult = await relay.dispatch({ event: { stage: 'render', payload: {} }, ctx: buildContext(1_000) });
    expect(softResult.kind).toBe('continue');
  });

  it('treats a non-200 remote response as a transport failure', async () => {
    const server = trackServer(
      await startMockRelayServer((_captured, res) => {
        res.writeHead(503, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'overloaded' }));
      }),
    );
    const relay = makeRelay({ endpointUrl: server.url });

    const result = await relay.dispatch({ event: buildEvent(), ctx: buildContext(1_000) });

    expect(result.kind).toBe('deny');
    expect((result as { reason: string }).reason).toContain('http-status');
  });

  it('applies the failure policy immediately when the budget is already exhausted (no request sent)', async () => {
    const server = trackServer(
      await startMockRelayServer((_captured, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ kind: 'allow' }));
      }),
    );
    const relay = makeRelay({ endpointUrl: server.url });

    const expiredContext: MiddlewareContext = {
      ...buildContext(1),
      budget: createMiddlewareBudget(1),
    };
    await new Promise((resolve) => setTimeout(resolve, 30));

    const result = await relay.dispatch({ event: buildEvent(), ctx: expiredContext });

    expect(result.kind).toBe('deny');
    expect((result as { reason: string }).reason).toContain('budget-exhausted');
    expect(server.requests).toHaveLength(0);
  });

  it('rejects non-loopback http endpoints at construction (TLS enforced off-loopback)', () => {
    expect(() => makeRelay({ endpointUrl: 'http://relay.example.com:8080/' })).toThrow(RemoteRelayConfigError);
    expect(() => makeRelay({ endpointUrl: 'ftp://relay.example.com/' })).toThrow(RemoteRelayConfigError);
    expect(() => makeRelay({ endpointUrl: 'not a url' })).toThrow(RemoteRelayConfigError);
    expect(() => makeRelay({ endpointUrl: 'https://relay.example.com/' })).not.toThrow();
  });
});

describe('ZavorthMiddlewareChainService relay integration', () => {
  const openServers: MockRelayServer[] = [];
  const createdRelays: RemoteMiddlewareRelay[] = [];

  afterEach(async () => {
    createdRelays.splice(0).forEach((relay) => relay.dispose());
    await Promise.all(openServers.splice(0).map((server) => server.close()));
  });

  const makeRelay = (config: ConstructorParameters<typeof RemoteMiddlewareRelay>[0]): RemoteMiddlewareRelay => {
    const relay = new RemoteMiddlewareRelay(config);
    createdRelays.push(relay);
    return relay;
  };

  it('runs the relay after local security and before plugin handlers', async () => {
    const server: MockRelayServer = await startMockRelayServer((_captured, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ kind: 'allow' }));
    });
    openServers.push(server);

    const chain = new ZavorthMiddlewareChainService();
    const order: string[] = [];

    const security: MiddlewareHandler<unknown> = async (event, _ctx, next) => {
      order.push('security');
      return next(event);
    };
    const plugin: MiddlewareHandler<unknown> = async (event, _ctx, next) => {
      order.push('plugin');
      return next(event);
    };

    chain.register({ handlerName: 'gatekeeper', tier: 'security', handler: security });
    chain.register({ handlerName: 'user-plugin', tier: 'plugin', handler: plugin });
    chain.attachRelay(makeRelay({ endpointUrl: server.url }));

    await chain.execute(buildEvent({ command: 'ls' }), buildContext(5_000));

    expect(order).toEqual(['security', 'plugin']);
    expect(server.requests).toHaveLength(1);
  });

  it('short-circuits before the relay when the local security tier denies', async () => {
    const server: MockRelayServer = await startMockRelayServer((_captured, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ kind: 'allow' }));
    });
    openServers.push(server);

    const chain = new ZavorthMiddlewareChainService();
    chain.register({
      handlerName: 'hardcoded-deny',
      tier: 'security',
      handler: async () => ({ kind: 'deny', reason: 'blocked locally' }),
    });
    chain.attachRelay(makeRelay({ endpointUrl: server.url }));

    const result = await chain.execute(buildEvent(), buildContext(5_000));

    expect(result.kind).toBe('deny');
    expect((result as { reason: string }).reason).toBe('blocked locally');
    expect(server.requests).toHaveLength(0);
  });

  it('blocks plugin handlers when the remote relay denies', async () => {
    const server: MockRelayServer = await startMockRelayServer((_captured, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ kind: 'deny', reason: 'fleet policy violation' }));
    });
    openServers.push(server);

    const chain = new ZavorthMiddlewareChainService();
    let pluginRan = false;
    chain.register({
      handlerName: 'user-plugin',
      tier: 'plugin',
      handler: async (event, _ctx, next) => {
        pluginRan = true;
        return next(event);
      },
    });
    chain.attachRelay(makeRelay({ endpointUrl: server.url }));

    const result = await chain.execute(buildEvent(), buildContext(5_000));

    expect(result.kind).toBe('deny');
    expect((result as { reason: string }).reason).toBe('fleet policy violation');
    expect(pluginRan).toBe(false);
  });

  it('detachRelay restores 100% local mode (no request, previous behavior)', async () => {
    const server: MockRelayServer = await startMockRelayServer((_captured, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ kind: 'allow' }));
    });
    openServers.push(server);

    const chain = new ZavorthMiddlewareChainService();
    const relay = makeRelay({ endpointUrl: server.url });
    chain.attachRelay(relay);
    chain.detachRelay();

    const result = await chain.execute(buildEvent(), buildContext(5_000));

    expect(result.kind).toBe('continue');
    expect(server.requests).toHaveLength(0);
  });

  it('attachRelay replaces a previously attached relay (idempotent re-attach)', async () => {
    const firstServer: MockRelayServer = await startMockRelayServer((_captured, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ kind: 'deny', reason: 'old fleet' }));
    });
    const secondServer: MockRelayServer = await startMockRelayServer((_captured, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ kind: 'allow' }));
    });
    openServers.push(firstServer, secondServer);

    const chain = new ZavorthMiddlewareChainService();
    chain.attachRelay(makeRelay({ endpointUrl: firstServer.url }));
    chain.attachRelay(makeRelay({ endpointUrl: secondServer.url }));

    const result = await chain.execute(buildEvent(), buildContext(5_000));

    expect(result.kind).toBe('continue');
    expect(firstServer.requests).toHaveLength(0);
    expect(secondServer.requests).toHaveLength(1);
  });
});

describe('RemoteMiddlewareRelay decision receipts (auditoria criptográfica)', () => {
  const openServers: MockRelayServer[] = [];
  const receipts: RemoteRelayDecisionReceipt[] = [];
  const sink = (receipt: RemoteRelayDecisionReceipt): void => {
    receipts.push(receipt);
  };

  afterEach(async () => {
    receipts.length = 0;
    await Promise.all(openServers.splice(0).map((server) => server.close()));
  });

  it('emite um receipt estruturado no allow remoto, com hash da decisão e link do envelope', async () => {
    const server = await startMockRelayServer((_captured, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ kind: 'allow' }));
    });
    openServers.push(server);
    const relay = new RemoteMiddlewareRelay({ endpointUrl: server.url, receiptSink: sink });

    const result = await relay.dispatch({ event: buildEvent(), ctx: buildContext(5_000) });

    expect(result.kind).toBe('continue');
    expect(receipts).toHaveLength(1);
    expect(receipts[0].decisionSource).toBe('remote');
    expect(receipts[0].decision).toBe('allow');
    expect(receipts[0].decisionHash).toBe(
      createHash('sha256').update(JSON.stringify({ kind: 'allow' })).digest('hex'),
    );
    expect(receipts[0].latencyMs).toBeGreaterThanOrEqual(0);
    expect(receipts[0].dispatchId).toBe(server.requests[0].body.dispatchId);
    expect(receipts[0].stage).toBe('pre_tool_call');
  });

  it('emite receipt de deny remoto transportando o motivo da frota', async () => {
    const server = await startMockRelayServer((_captured, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ kind: 'deny', reason: 'fleet policy: not today' }));
    });
    openServers.push(server);
    const relay = new RemoteMiddlewareRelay({ endpointUrl: server.url, receiptSink: sink });

    const result = await relay.dispatch({ event: buildEvent(), ctx: buildContext(5_000) });

    expect(result.kind).toBe('deny');
    expect(receipts[0].decisionSource).toBe('remote');
    expect(receipts[0].decision).toBe('deny');
    expect(receipts[0].reason).toBe('fleet policy: not today');
  });

  it('timeout de transporte vira receipt failure com causa timeout (fail-closed)', async () => {
    const server = await startMockRelayServer((_captured, res) => {
      setTimeout(() => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ kind: 'allow' }));
      }, 400);
    });
    openServers.push(server);
    const relay = new RemoteMiddlewareRelay({ endpointUrl: server.url, receiptSink: sink });

    const result = await relay.dispatch({ event: buildEvent(), ctx: buildContext(80) });

    expect(result.kind).toBe('deny');
    expect(receipts).toHaveLength(1);
    expect(receipts[0].decisionSource).toBe('failure');
    expect(receipts[0].decision).toBe('deny');
    expect(receipts[0].failureCause).toBe('timeout');
    expect(receipts[0].latencyMs).toBeLessThan(400);
  });

  it('queda de remoto em stage render vira receipt fail-soft de continue', async () => {
    const deadServer = await startMockRelayServer(() => {});
    await deadServer.close();
    const relay = new RemoteMiddlewareRelay({ endpointUrl: deadServer.url, receiptSink: sink });

    const result = await relay.dispatch({ event: { stage: 'render', payload: {} }, ctx: buildContext(1_000) });

    expect(result.kind).toBe('continue');
    expect(receipts).toHaveLength(1);
    expect(receipts[0].decisionSource).toBe('failure');
    expect(receipts[0].decision).toBe('continue');
    expect(receipts[0].failureCause).toBe('network');
  });

  it('um sink quebrado nunca derruba o dispatch (observabilidade isolada)', async () => {
    const server = await startMockRelayServer((_captured, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ kind: 'allow' }));
    });
    openServers.push(server);
    const brokenSink = (): void => {
      throw new Error('sink exploded');
    };
    const relay = new RemoteMiddlewareRelay({ endpointUrl: server.url, receiptSink: brokenSink });

    const result = await relay.dispatch({ event: buildEvent(), ctx: buildContext(5_000) });

    expect(result.kind).toBe('continue');
  });

  it('budget esgotado emite receipt sem nenhuma chamada de rede', async () => {
    const server = await startMockRelayServer((_captured, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ kind: 'allow' }));
    });
    openServers.push(server);
    const relay = new RemoteMiddlewareRelay({ endpointUrl: server.url, receiptSink: sink });

    const context = buildContext(1);
    await new Promise((resolve) => setTimeout(resolve, 30));

    const result = await relay.dispatch({ event: buildEvent(), ctx: context });

    expect(result.kind).toBe('deny');
    expect(receipts).toHaveLength(1);
    expect(receipts[0].failureCause).toBe('budget-exhausted');
    expect(receipts[0].decisionSource).toBe('failure');
    expect(receipts[0].decision).toBe('deny');
    expect(server.requests).toHaveLength(0);
  });
});
