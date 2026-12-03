import http from 'node:http';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';

interface WorkerOptions {
  readonly profileId: string;
  readonly token: string;
  readonly host: string;
  readonly port: number;
}

function parseArgs(argv: readonly string[]): WorkerOptions {
  let profileId = 'default';
  let token = process.env.ZAVORTH_PROFILE_BACKEND_TOKEN || crypto.randomBytes(16).toString('hex');
  let host = '127.0.0.1';
  let port = 0;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--profile' && argv[i + 1]) {
      profileId = argv[i + 1];
      i += 1;
    } else if (arg === '--token' && argv[i + 1]) {
      token = argv[i + 1];
      i += 1;
    } else if (arg === '--host' && argv[i + 1]) {
      host = argv[i + 1];
      i += 1;
    } else if (arg === '--port' && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (Number.isFinite(parsed) && parsed >= 0) {
        port = Math.floor(parsed);
      }
      i += 1;
    }
  }

  return { profileId, token, host, port };
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  const startedAt = Date.now();
  let lastTouchAt = startedAt;
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', `http://${opts.host}`).pathname;
    if (pathname === '/api/health' || pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          profileId: opts.profileId,
          pid: process.pid,
          uptimeMs: Date.now() - startedAt,
          lastTouchAt,
        }),
      );
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
  });

  const wss = new WebSocketServer({ server });

  wss.on('connection', (socket: WebSocket) => {
    socket.send(
      JSON.stringify({
        type: 'ready',
        connectionId: `profile-${opts.profileId}-${process.pid}`,
        protocolVersion: '2.0.0',
        capabilities: {
          protocolVersion: '2.0.0',
          profileId: opts.profileId,
          pid: process.pid,
        },
      }),
    );

    socket.on('message', (raw) => {
      let frame: { id?: string | number; method?: string; params?: Record<string, unknown> };
      try {
        frame = JSON.parse(String(raw)) as {
          id?: string | number;
          method?: string;
          params?: Record<string, unknown>;
        };
      } catch {
        return;
      }
      lastTouchAt = Date.now();
      if (frame.id === undefined) return;

      if (frame.method === 'system.ping') {
        socket.send(
          JSON.stringify({
            jsonrpc: '2.0',
            id: frame.id,
            result: { ok: true, pong: true, profileId: opts.profileId, pid: process.pid },
          }),
        );
        return;
      }

      if (frame.method === 'gateway.profile.info') {
        socket.send(
          JSON.stringify({
            jsonrpc: '2.0',
            id: frame.id,
            result: {
              profileId: opts.profileId,
              pid: process.pid,
              startedAt,
              lastTouchAt,
            },
          }),
        );
        return;
      }

      if (frame.method === 'session.list') {
        socket.send(
          JSON.stringify({
            jsonrpc: '2.0',
            id: frame.id,
            result: { sessions: [], total: 0 },
          }),
        );
        return;
      }

      if (frame.method === 'codex.list') {
        socket.send(
          JSON.stringify({
            jsonrpc: '2.0',
            id: frame.id,
            result: { codices: [] },
          }),
        );
        return;
      }

      socket.send(
        JSON.stringify({
          jsonrpc: '2.0',
          id: frame.id,
          error: {
            code: -32601,
            message: `Unsupported method "${String(frame.method ?? '')}" on profile backend "${opts.profileId}"`,
          },
        }),
      );
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port, opts.host, () => resolve());
  });

  const addr = server.address() as AddressInfo;
  const boundPort = addr.port;
  const httpUrl = `http://${opts.host}:${boundPort}`;
  const wsUrl = `ws://${opts.host}:${boundPort}/`;

  let closing = false;
  const shutdown = (): void => {
    if (closing) return;
    closing = true;
    for (const client of wss.clients) {
      try {
        client.close();
      } catch {
        client.terminate();
      }
    }
    wss.close(() => {
      server.close(() => {
        process.exit(0);
      });
    });
    setTimeout(() => process.exit(0), 500).unref();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  process.on('disconnect', shutdown);
  process.stdin?.on('end', shutdown);
  process.stdin?.resume();

  process.stdout.write(
    `ZAVORTH_PROFILE_BACKEND_READY ${JSON.stringify({
      profileId: opts.profileId,
      pid: process.pid,
      port: boundPort,
      httpUrl,
      wsUrl,
    })}\n`,
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack || error.message : String(error);
  process.stderr.write(`[ProfileBackendWorker] Fatal error: ${message}\n`);
  process.exit(1);
});
