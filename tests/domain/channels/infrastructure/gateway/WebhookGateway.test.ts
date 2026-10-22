import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config } from '../../../../../src/config/index.js';
import { MatrixGateway } from '../../../../../src/domain/channels/infrastructure/plugins/simple/registerChannelGateways.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('WebhookGateway live delivery', () => {
  const originalBaseUrl = config.matrixBaseUrl;
  const originalToken = config.matrixAccessToken;

  afterEach(() => {
    (asPartial(config)).matrixBaseUrl = originalBaseUrl;
    (asPartial(config)).matrixAccessToken = originalToken;
  });

  it('delivers configured Matrix messages through HTTP instead of silently queuing an outbox file', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-webhook-gateway-'));
    (asPartial(config)).matrixBaseUrl = 'https://matrix.example.test';
    (asPartial(config)).matrixAccessToken = 'token';
    const fetchImpl = jest.fn(async () => new Response('{}', { status: 200 }));
    const gateway = new MatrixGateway({
      eventBus: asPartial({ emit: jest.fn() }),
      policyManager: asPartial({ verifyAccess: jest.fn(async () => true) }),
      fetchImpl: asPartial(fetchImpl),
      outboxDir: path.join(root, 'outbox'),
      statusFile: path.join(root, 'status.json'),
    });

    try {
      const delivery = await gateway.sendMessage({ text: 'hello', recipients: ['!room:example.test'] });
      expect(delivery).toEqual(expect.objectContaining({ ok: true, status: 'delivered', httpStatus: 200 }));
      expect(fetchImpl).toHaveBeenCalledWith(
        expect.stringContaining('/rooms/!room%3Aexample.test/send/m.room.message/'),
        expect.objectContaining({ method: 'PUT' }),
      );
      expect(fs.readdirSync(path.join(root, 'outbox'))).toEqual([]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('records the actual gateway id when inbound policy blocks a message', async () => {
    const logged: Array<Record<string, unknown>> = [];
    const gateway = new MatrixGateway({
      eventBus: asPartial({ emit: jest.fn() }),
      policyManager: asPartial({ verifyAccess: jest.fn(async () => false) }),
      auditLogger: asPartial({ logChannelAccessDecision: (entry: unknown) => logged.push(entry) }),
    });

    const accepted = await gateway.onMessageReceived({
      sender: '@user:example.test',
      room_id: '!room:example.test',
      content: { body: 'hello' },
    });
    expect(accepted).toBe(false);
    expect(logged[0]).toEqual(expect.objectContaining({ channel: 'matrix' }));
  });

  it('authorizes the sender before processing an untrusted voice attachment', async () => {
    const gateway = new MatrixGateway({
      eventBus: asPartial({ emit: jest.fn() }),
      policyManager: asPartial({ verifyAccess: jest.fn(async () => false) }),
      auditLogger: asPartial({ logChannelAccessDecision: jest.fn() }),
    });
    const accepted = await gateway.onMessageReceived({
      sender: '@blocked:example.test',
      room_id: '!room:example.test',
      audio_url: 'https://media.example.test/costly.ogg',
      content: { body: '' },
    });
    expect(accepted).toBe(false);
  });

  describe('Transient error handling and outbox retry queuing', () => {
    it('correctly identifies transient errors', () => {
      const gateway = new MatrixGateway({
        eventBus: asPartial({ emit: jest.fn() }),
        policyManager: asPartial({ verifyAccess: jest.fn(async () => true) }),
      });

      expect(
        gateway.isTransientError({
          ok: false,
          status: 'failed',
          transport: 'matrix',
          httpStatus: 429,
          reason: 'Too Many Requests',
        }),
      ).toBe(true);
      expect(
        gateway.isTransientError({
          ok: false,
          status: 'failed',
          transport: 'matrix',
          httpStatus: 503,
          reason: 'Service Unavailable',
        }),
      ).toBe(true);
      expect(
        gateway.isTransientError({
          ok: false,
          status: 'failed',
          transport: 'matrix',
          httpStatus: 400,
          reason: 'Bad Request',
        }),
      ).toBe(false);
      expect(
        gateway.isTransientError({ ok: false, status: 'failed', transport: 'matrix', reason: 'fetch failed' }),
      ).toBe(true);
      expect(
        gateway.isTransientError({ ok: false, status: 'failed', transport: 'matrix', reason: 'Connection timeout' }),
      ).toBe(true);
    });

    it('queues message to outbox on transient live delivery failure', async () => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-webhook-gateway-retry-'));
      (asPartial(config)).matrixBaseUrl = 'https://matrix.example.test';
      (asPartial(config)).matrixAccessToken = 'token';
      const fetchImpl = jest.fn(async () => new Response('Internal Server Error', { status: 500 }));
      const gateway = new MatrixGateway({
        eventBus: asPartial({ emit: jest.fn() }),
        policyManager: asPartial({ verifyAccess: jest.fn(async () => true) }),
        fetchImpl: asPartial(fetchImpl),
        outboxDir: path.join(root, 'outbox'),
        statusFile: path.join(root, 'status.json'),
      });

      try {
        const delivery = await gateway.sendMessage({ text: 'hello retry', recipients: ['!room:example.test'] });
        expect(delivery.status).toBe('queued');
        expect(delivery.transport).toBe('local-outbox');

        const files = fs.readdirSync(path.join(root, 'outbox'));
        expect(files.length).toBe(1);
        const queuedEnvelope = JSON.parse(fs.readFileSync(path.join(root, 'outbox', files[0]), 'utf8'));
        expect(queuedEnvelope.message).toBe('hello retry');
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    });
  });
});
