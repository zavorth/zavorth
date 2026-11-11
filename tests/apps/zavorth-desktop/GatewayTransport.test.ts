import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from '@jest/globals';
import { WebSocketServer, type WebSocket } from 'ws';
import { GatewayTransport } from '../../../apps/zavorth-desktop/electron/bridge/gateway/GatewayTransport';
import type { DesktopDeviceIdentity } from '../../../apps/zavorth-desktop/electron/bridge/gateway/DeviceIdentity';

type Frame = {
  type?: string;
  id?: string;
  method?: string;
  params?: Record<string, unknown>;
  ok?: boolean;
  event?: string;
  payload?: unknown;
};

const servers: WebSocketServer[] = [];

/** Creates the Ed25519 identity the desktop presents to the Gateway. */
function createTestIdentity(): DesktopDeviceIdentity {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const der = crypto.createPublicKey(publicKey).export({ type: 'spki', format: 'der' });
  const raw = der.subarray(der.length - 32);
  return {
    deviceId: crypto.createHash('sha256').update(raw).digest('hex'),
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
  };
}

/**
 * A Gateway that speaks the canonical protocol: a challenge, a `connect`
 * request, a `hello-ok` answer and the canonical request/response frames.
 */
async function startGateway(): Promise<{
  url: string;
  received: Frame[];
  waitForMethod: (method: string) => Promise<Frame>;
}> {
  const server = new WebSocketServer({ port: 0 });
  servers.push(server);
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  const received: Frame[] = [];

  server.on('connection', (socket: WebSocket) => {
    socket.send(
      JSON.stringify({
        type: 'event',
        event: 'connect.challenge',
        payload: { nonce: 'nonce-1', ts: Date.now(), capabilities: [] },
      }),
    );
    socket.on('message', (raw) => {
      const frame = JSON.parse(raw.toString()) as Frame;
      received.push(frame);
      if (frame.method === 'connect') {
        socket.send(
          JSON.stringify({
            type: 'res',
            id: frame.id,
            ok: true,
            payload: {
              type: 'hello-ok',
              protocol: 4,
              server: { version: 'test', connId: 'conn-1' },
              features: { methods: ['chat.send'], events: ['chat'] },
              snapshot: {},
            },
          }),
        );
        return;
      }
      if (frame.method === 'chat.send') {
        socket.send(JSON.stringify({ type: 'res', id: frame.id, ok: true, payload: {} }));
        const sessionKey = String(frame.params?.sessionKey ?? '');
        socket.send(
          JSON.stringify({
            type: 'event',
            event: 'chat',
            payload: { runId: 'run-1', sessionKey, seq: 0, state: 'delta', deltaText: 'Hello' },
          }),
        );
        socket.send(
          JSON.stringify({
            type: 'event',
            event: 'chat',
            payload: { runId: 'run-1', sessionKey, seq: 1, state: 'final' },
          }),
        );
        return;
      }
      socket.send(
        JSON.stringify({
          type: 'res',
          id: frame.id,
          ok: false,
          error: { code: 'method_not_found', message: `unknown method '${frame.method}'` },
        }),
      );
    });
  });

  const waitForMethod = async (method: string): Promise<Frame> => {
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      const found = received.find((frame) => frame.method === method);
      if (found) {
        return found;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`the gateway never received '${method}'`);
  };

  return { url: `ws://127.0.0.1:${port}/`, received, waitForMethod };
}

async function waitUntil(predicate: () => boolean, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('the condition was never met');
}

afterEach(async () => {
  for (const server of servers.splice(0)) {
    await new Promise((resolve) => server.close(resolve));
  }
});

describe('the desktop Gateway transport', () => {
  it('completes the handshake and streams a chat answer', async () => {
    const gateway = await startGateway();
    const transport = new GatewayTransport({
      profile: { url: gateway.url },
      identity: createTestIdentity(),
      clientVersion: 'test',
    });
    const events: Frame[] = [];
    transport.subscribe((event) => events.push(event));
    transport.start();

    await waitUntil(() => transport.connected);
    expect(transport.connected).toBe(true);

    const connect = await gateway.waitForMethod('connect');
    expect(connect.type).toBe('req');
    expect(connect.params?.client).toMatchObject({ mode: 'ui' });
    expect(connect.params?.minProtocol).toBe(4);
    expect(connect.params?.maxProtocol).toBe(4);
    // The Gateway binds the scopes it grants to the device that signed the handshake.
    const device = connect.params?.device as Record<string, unknown>;
    expect(typeof device.id).toBe('string');
    expect(typeof device.publicKey).toBe('string');
    expect(typeof device.signature).toBe('string');
    expect(device.nonce).toBe('nonce-1');

    await transport.request('chat.send', {
      sessionKey: 'session-1',
      message: 'hello gateway',
      idempotencyKey: 'idem-1',
    });

    const chatSend = await gateway.waitForMethod('chat.send');
    expect(chatSend.type).toBe('req');
    expect(chatSend.params?.sessionKey).toBe('session-1');
    expect(chatSend.params?.message).toBe('hello gateway');
    expect(chatSend.params?.idempotencyKey).toBe('idem-1');

    await waitUntil(() => events.some((event) => event.event === 'chat'));
    const chatEvents = events.filter((event) => event.event === 'chat');
    expect(chatEvents.length).toBeGreaterThanOrEqual(2);
    expect((chatEvents[0]?.payload as { deltaText?: string })?.deltaText).toBe('Hello');
    expect((chatEvents[1]?.payload as { state?: string })?.state).toBe('final');

    transport.stop();
  });

  it('surfaces the Gateway error of a rejected call', async () => {
    const gateway = await startGateway();
    const transport = new GatewayTransport({
      profile: { url: gateway.url },
      identity: createTestIdentity(),
      clientVersion: 'test',
    });
    transport.start();
    await waitUntil(() => transport.connected);

    await expect(transport.request('does.not.exist', {})).rejects.toThrow();

    transport.stop();
  });
});
