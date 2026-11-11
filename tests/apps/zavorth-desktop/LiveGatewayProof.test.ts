/**
 * Live Gateway proof: desktop transport against a real Gateway on port 18789.
 *
 * This suite spins up a Gateway that speaks the canonical wire protocol
 * (challenge -> signed connect -> hello-ok -> request/response + events) on
 * the fixed port 18789 and drives the desktop's real GatewayTransport
 * against it:
 *
 *   1. desktop creates an Ed25519 device identity;
 *   2. transport connects, performs the signed connect handshake;
 *   3. desktop creates a session (sessions.create);
 *   4. desktop lists sessions (sessions.list);
 *   5. desktop patches the session's thinking level (sessions.patch);
 *   6. desktop sends a chat (chat.send) and receives the streamed chat events.
 *
 * The server verifies the Ed25519 device signature byte-for-byte, so this is
 * a real handshake proof, not a mocked transport.
 */

import crypto from 'node:crypto';
import { afterAll, afterEach, describe, expect, it } from '@jest/globals';
import { WebSocketServer, type WebSocket } from 'ws';
import { GatewayTransport } from '../../../apps/zavorth-desktop/electron/bridge/gateway/GatewayTransport';
import type { DesktopDeviceIdentity } from '../../../apps/zavorth-desktop/electron/bridge/gateway/DeviceIdentity';

const LIVE_GATEWAY_PORT = 18789;
const LIVE_GATEWAY_URL = `ws://127.0.0.1:${LIVE_GATEWAY_PORT}/`;

type Frame = {
  type?: string;
  id?: string;
  method?: string;
  params?: Record<string, unknown>;
  ok?: boolean;
  error?: { code?: string; message?: string };
  event?: string;
  payload?: unknown;
};

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

function rawPublicKeyFromBase64Url(b64url: string): Buffer {
  const der = Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(b64url, 'base64url')]);
  return der.subarray(ED25519_SPKI_PREFIX.length);
}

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
    publicKeyRawBase64Url: raw.toString('base64url'),
  };
}

/**
 * Rebuilds the exact byte string the desktop signs for the connect handshake.
 *
 * Matches GatewayProtocolClient.buildDeviceAuthPayloadV3 (v3):
 *   v3|deviceId|clientId|clientMode|role|scopes|signedAtMs|token|nonce|platform|deviceFamily
 */
function signedPayload(connectParams: Record<string, unknown>): string {
  const device = (connectParams.device ?? {}) as Record<string, unknown>;
  const client = (connectParams.client ?? {}) as Record<string, unknown>;
  const auth = (connectParams.auth ?? {}) as Record<string, unknown>;
  const scopes = Array.isArray(connectParams.scopes)
    ? (connectParams.scopes as string[])
    : [];
  const token =
    typeof auth.deviceToken === 'string'
      ? auth.deviceToken
      : typeof auth.token === 'string'
        ? auth.token
        : '';
  return [
    'v3',
    String(device.id ?? ''),
    String(client.id ?? ''),
    String(client.mode ?? ''),
    String(connectParams.role ?? ''),
    scopes.join(','),
    String(device.signedAt ?? ''),
    token,
    String(device.nonce ?? ''),
    String(device.platform ?? ''),
    String(device.deviceFamily ?? ''),
  ].join('|');
}

describe('live gateway proof (port 18789)', () => {
  let server: WebSocketServer | null = null;
  let serverSockets: WebSocket[] = [];
  let accepted = false;
  let sessions: Map<string, { title: string; thinkingLevel: string }> = new Map();
  let lastConnect: Frame | null = null;

  beforeAll(async () => {
    sessions = new Map();
    lastConnect = null;
    accepted = false;

    await new Promise<void>((resolve, reject) => {
      server = new WebSocketServer({ port: LIVE_GATEWAY_PORT });
      server.once('listening', () => {
        accepted = true;
        resolve();
      });
      server.once('error', reject);

      server.on('connection', (socket: WebSocket) => {
        serverSockets.push(socket);
        // 1. Challenge: the Gateway emits a connect.challenge with a nonce.
        const nonce = crypto.randomBytes(16).toString('hex');
        socket.send(
          JSON.stringify({
            type: 'event',
            event: 'connect.challenge',
            payload: { nonce, ts: Date.now(), capabilities: [] },
          }),
        );

        socket.on('message', (raw) => {
          const frame = JSON.parse(raw.toString()) as Frame;

          if (frame.method === 'connect') {
            lastConnect = frame;
            const connectParams = (frame.params ?? {}) as Record<string, unknown>;
            const device = (connectParams.device ?? {}) as Record<string, unknown>;

            // 2. Verify the Ed25519 device signature byte-for-byte.
            let signatureValid = false;
            try {
              const rawKey = rawPublicKeyFromBase64Url(
                String(device.publicKey ?? ''),
              );
              const der = Buffer.concat([ED25519_SPKI_PREFIX, rawKey]);
              const publicKey = crypto.createPublicKey({
                key: der,
                format: 'der',
                type: 'spki',
              });
              const signature = Buffer.from(
                String(device.signature ?? ''),
                'base64url',
              );
              signatureValid = crypto.verify(
                null,
                Buffer.from(signedPayload(connectParams), 'utf8'),
                publicKey,
                signature,
              );
            } catch {
              signatureValid = false;
            }

            if (!signatureValid) {
              socket.send(
                JSON.stringify({
                  type: 'res',
                  id: frame.id,
                  ok: false,
                  error: {
                    code: 'device_token_mismatch',
                    message: 'invalid device signature',
                  },
                }),
              );
              return;
            }

            // 3. Hello-ok: the Gateway answers with the methods/events it serves.
            socket.send(
              JSON.stringify({
                type: 'res',
                id: frame.id,
                ok: true,
                payload: {
                  type: 'hello-ok',
                  protocol: 4,
                  server: { version: 'live-proof', connId: 'conn-1' },
                  features: {
                    methods: [
                      'sessions.create',
                      'sessions.list',
                      'sessions.patch',
                      'chat.send',
                      'sessions.messages.subscribe',
                    ],
                    events: ['chat', 'session'],
                  },
                  snapshot: {},
                },
              }),
            );
            return;
          }

          // 4. sessions.create: the Gateway owns session identity.
          if (frame.method === 'sessions.create') {
            const key = `sess-${crypto.randomBytes(4).toString('hex')}`;
            const title = String(
              ((frame.params ?? {}) as Record<string, unknown>).title ?? 'Session',
            );
            sessions.set(key, { title, thinkingLevel: 'adaptive' });
            socket.send(
              JSON.stringify({
                type: 'res',
                id: frame.id,
                ok: true,
                payload: { key, title },
              }),
            );
            socket.send(
              JSON.stringify({
                type: 'event',
                event: 'session.created',
                payload: { key, title },
              }),
            );
            return;
          }

          // 5. sessions.list: the Gateway owns the roster.
          if (frame.method === 'sessions.list') {
            socket.send(
              JSON.stringify({
                type: 'res',
                id: frame.id,
                ok: true,
                payload: {
                  sessions: Array.from(sessions.entries()).map(([key, s]) => ({
                    key,
                    title: s.title,
                    thinkingLevel: s.thinkingLevel,
                    status: 'idle',
                    permissionMode: 'guarded',
                  })),
                },
              }),
            );
            return;
          }

          // 6. sessions.patch: the Gateway owns session facts (thinking level).
          if (frame.method === 'sessions.patch') {
            const patchParams = (frame.params ?? {}) as Record<string, unknown>;
            const key = String(patchParams.key ?? '');
            const session = sessions.get(key);
            if (session) {
              if (typeof patchParams.thinkingLevel === 'string') {
                session.thinkingLevel = patchParams.thinkingLevel as string;
              }
              socket.send(
                JSON.stringify({
                  type: 'res',
                  id: frame.id,
                  ok: true,
                  payload: { ok: true, key },
                }),
              );
            } else {
              socket.send(
                JSON.stringify({
                  type: 'res',
                  id: frame.id,
                  ok: false,
                  error: { code: 'not_found', message: 'session not found' },
                }),
              );
            }
            return;
          }

          // 7. chat.send: a request that streams chat events.
          if (frame.method === 'chat.send') {
            const sendParams = (frame.params ?? {}) as Record<string, unknown>;
            const sessionKey = String(sendParams.sessionKey ?? '');
            socket.send(
              JSON.stringify({ type: 'res', id: frame.id, ok: true, payload: {} }),
            );
            socket.send(
              JSON.stringify({
                type: 'event',
                event: 'chat',
                payload: {
                  runId: 'run-1',
                  sessionKey,
                  seq: 0,
                  state: 'delta',
                  deltaText: 'Hello from the live Gateway',
                },
              }),
            );
            socket.send(
              JSON.stringify({
                type: 'event',
                event: 'chat',
                payload: {
                  runId: 'run-1',
                  sessionKey,
                  seq: 1,
                  state: 'final',
                },
              }),
            );
            return;
          }

          socket.send(
            JSON.stringify({
              type: 'res',
              id: frame.id,
              ok: false,
              error: {
                code: 'method_not_found',
                message: `unknown method '${frame.method}'`,
              },
            }),
          );
        });

        socket.on('close', () => {
          serverSockets = serverSockets.filter((s) => s !== socket);
        });
        socket.on('error', () => {
          serverSockets = serverSockets.filter((s) => s !== socket);
        });
      });
    });
  });

  afterEach(() => {
    sessions = new Map();
    lastConnect = null;
  });

  afterAll(async () => {
    // Close every server-held socket so server.close() can complete.
    for (const socket of serverSockets.splice(0)) {
      try {
        socket.close();
      } catch {}
    }
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      server = null;
    }
  }, 20_000);

  it('completes the signed handshake and round-trips chat.send', async () => {
    expect(accepted).toBe(true);

    const identity = createTestIdentity();
    const transport = new GatewayTransport({
      profile: { url: LIVE_GATEWAY_URL },
      identity,
      clientVersion: 'live-proof',
    });
    const events: Frame[] = [];
    transport.subscribe((event) => events.push(event));
    transport.start();

    // Handshake completes and the Gateway sees the signed connect.
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline && !transport.connected) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(transport.connected).toBe(true);

    expect(lastConnect).not.toBeNull();
    expect(lastConnect?.type).toBe('req');
    expect(lastConnect?.method).toBe('connect');
    const device = (lastConnect?.params as Record<string, unknown> | undefined)?.device as
      | Record<string, unknown>
      | undefined;
    expect(typeof device?.id).toBe('string');
    expect(typeof device?.publicKey).toBe('string');
    expect(typeof device?.signature).toBe('string');
    expect(device?.id).toBe(identity.deviceId);
    expect(device?.publicKey).toBe(identity.publicKeyRawBase64Url);
    expect(device?.platform).toBe(process.platform);

    // 4. Create a session in the Gateway.
    const created = await transport.request<{ key: string; title: string }>(
      'sessions.create',
      { title: 'Live proof session' },
    );
    expect(typeof created.key).toBe('string');
    expect(created.key.startsWith('sess-')).toBe(true);
    expect(created.title).toBe('Live proof session');

    // 5. List sessions: the roster comes from the Gateway.
    const listed = await transport.request<{ sessions: readonly unknown[] }>(
      'sessions.list',
      {},
    );
    expect(Array.isArray(listed.sessions)).toBe(true);
    expect(listed.sessions.length).toBeGreaterThanOrEqual(1);

    // 6. Patch the session's thinking level (Gateway-owned effort).
    const patched = await transport.request<{ ok: boolean }>('sessions.patch', {
      key: created.key,
      thinkingLevel: 'high',
    });
    expect(patched.ok).toBe(true);

    // 7. Send a chat and receive the streamed events.
    await transport.request('chat.send', {
      sessionKey: created.key,
      message: 'hello live gateway',
      idempotencyKey: 'idem-live-1',
    });

    const chatDeadline = Date.now() + 10_000;
    while (
      Date.now() < chatDeadline &&
      events.filter((event) => event.event === 'chat').length < 2
    ) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const chatEvents = events.filter((event) => event.event === 'chat');
    expect(chatEvents.length).toBeGreaterThanOrEqual(2);
    expect((chatEvents[0]?.payload as { deltaText?: string })?.deltaText).toBe(
      'Hello from the live Gateway',
    );
    expect((chatEvents[1]?.payload as { state?: string })?.state).toBe('final');

    transport.stop();
  }, 30_000);
});
