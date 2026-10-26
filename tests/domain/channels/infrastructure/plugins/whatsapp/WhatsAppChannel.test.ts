import { describe, it, expect, jest, beforeAll, beforeEach, afterAll } from '@jest/globals';
const vi = jest;
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import type { ActionAdmission } from '../../../../../../src/domain/agent-control/AgentActionBarrier.js';
import type { ChannelSemanticInteractionEvent } from '../../../../../../src/domain/channels/application/surface-ports/ChannelSurfaceOpsPort.js';
import {
  WhatsAppChannel,
  WHATSAPP_MESSAGE_MAX_LENGTH,
  WHATSAPP_MIN_EDIT_INTERVAL_MS,
  WHATSAPP_MAX_PAYLOAD_BYTES,
  type WhatsAppChannelConfig,
  type WhatsAppChannelDeps,
} from '../../../../../../src/domain/channels/infrastructure/plugins/whatsapp/WhatsAppChannel.js';
import { WhatsAppGateway } from '../../../../../../src/domain/channels/infrastructure/plugins/whatsapp/WhatsAppGateway.js';

/**
 * WhatsAppChannel — Phase C4.5 canonical construction suite.
 *
 * All channel external boundaries are mocked (surfaceOps / centralRuntime /
 * barrier / runtimeEventBus / transport, per the canonical construction
 * standard). The gateway security block exercises the REAL WhatsAppGateway
 * against a throwaway directory tree, proving the Phase C4.5 timing-safe
 * cures: the GET hub.verify_token handshake and the X-Hub-Signature-256
 * POST validation (fail-closed).
 */

jest.mock('../../../../../../src/shared/config/index.js', () => {
  const actualConfigModule = jest.requireActual('../../../../../../src/shared/config/index.js') as Record<string, unknown>;
  const configFactory = jest.requireActual('../../../../../../src/shared/config/sections/configFactory.js') as typeof import(
    '../../../../../../src/shared/config/sections/configFactory.js'
  );

  // The real config singleton freezes env-derived values at module load.
  // Expose a lazy view that rebuilds the config from process.env on every
  // read so gateway tests never depend on the machine-level environment.
  const lazyConfig = new Proxy<Record<PropertyKey, unknown>>({}, {
    get(_target, property) {
      if (typeof property === 'symbol') {
        return undefined;
      }
      return Reflect.get(configFactory.buildZavorthConfig(), property);
    },
    has(_target, property) {
      return Reflect.has(configFactory.buildZavorthConfig(), property);
    },
  });

  return { ...actualConfigModule, config: lazyConfig };
});

const PHONE_NUMBER = '5511999999999';
const SESSION_ID = `whatsapp:${PHONE_NUMBER}`;

function createAdmission(): ActionAdmission {
  const controller = new AbortController();
  return {
    signal: controller.signal,
    toolName: 'whatsapp_ingress',
    surface: 'whatsapp',
    release: vi.fn(),
  };
}

function createInboundMessage(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    from: PHONE_NUMBER,
    id: 'wamid.original',
    timestamp: '1712345678',
    type: 'text',
    text: { body: 'continue a tarefa' },
    ...overrides,
  };
}

function createSemanticEvent(
  overrides: Partial<ChannelSemanticInteractionEvent> = {},
): ChannelSemanticInteractionEvent {
  return {
    version: 'semantic-interaction/v1',
    surface: 'whatsapp',
    kind: 'command',
    controlId: null,
    optionId: null,
    approvalId: null,
    choice: null,
    action: 'unknown',
    raw: 'continue a tarefa',
    actorId: PHONE_NUMBER,
    sessionId: SESSION_ID,
    ...overrides,
  };
}

type ParseInput = {
  raw: string;
  kindHint: string;
  sessionId: string;
  actorId: string | null;
};

function parseInbound(input: ParseInput): ChannelSemanticInteractionEvent | null {
  if (!input.raw) return null;
  return {
    version: 'semantic-interaction/v1',
    surface: 'whatsapp',
    kind: input.kindHint === 'callback' ? 'callback' : 'command',
    controlId: null,
    optionId: null,
    approvalId: null,
    choice: null,
    action: 'unknown',
    raw: input.raw,
    actorId: input.actorId,
    sessionId: input.sessionId,
  };
}

interface HarnessOptions {
  config?: Partial<WhatsAppChannelConfig>;
  admitResult?: ActionAdmission | null;
}

interface Harness {
  channel: WhatsAppChannel;
  parseSurfaceInteraction: ReturnType<typeof vi.fn>;
  admit: ReturnType<typeof vi.fn>;
  emit: ReturnType<typeof vi.fn>;
  sendMessage: ReturnType<typeof vi.fn>;
  uploadFile: ReturnType<typeof vi.fn>;
}

function createHarness(options: HarnessOptions = {}): Harness {
  const parseSurfaceInteraction = vi.fn((input: ParseInput) => parseInbound(input));
  const receiveCanonicalEvent = vi.fn().mockResolvedValue({ handled: true, status: 'success' });
  const sendReply = vi
    .fn()
    .mockResolvedValue({ ok: true, channelId: 'whatsapp', status: 'delivered', timestamp: new Date().toISOString() });
  const admit = vi.fn(async () =>
    options.admitResult === undefined ? createAdmission() : options.admitResult,
  );
  const emit = vi.fn();
  const sendMessage = vi.fn().mockResolvedValue({ messageId: 'wamid.reply.1' });
  const uploadFile = vi.fn().mockResolvedValue({ messageId: 'wamid.media.1' });
  const deps = {
    surfaceOps: { parseSurfaceInteraction },
    centralRuntime: { receiveCanonicalEvent, sendReply },
    barrier: { admit },
    runtimeEventBus: { emit },
    transport: { sendMessage, uploadFile },
  } as unknown as WhatsAppChannelDeps;
  const channel = new WhatsAppChannel(
    { botToken: 'whatsapp-bot-token', ...options.config },
    deps,
  );
  return {
    channel,
    parseSurfaceInteraction,
    admit,
    emit,
    sendMessage,
    uploadFile,
  };
}

describe('WhatsAppChannel', () => {
  it('declares the canonical capability manifest', () => {
    const { channel } = createHarness();
    expect(channel.capabilities.pacing.streamMode).toBe('accumulated');
    expect(channel.capabilities.pacing.minEditIntervalMs).toBe(0);
    expect(channel.capabilities.pacing.minEditIntervalMs).toBe(WHATSAPP_MIN_EDIT_INTERVAL_MS);
    expect(channel.capabilities.text.maxMessageLength).toBe(4096);
    expect(channel.capabilities.text.maxMessageLength).toBe(WHATSAPP_MESSAGE_MAX_LENGTH);
    expect(channel.capabilities.text.supportsMarkdown).toBe(false);
    expect(channel.capabilities.media.supportedTypes).toEqual([
      'image',
      'audio',
      'video',
      'document',
      'sticker',
      'location',
      'contact',
    ]);
    expect(channel.capabilities.media.maxPayloadBytes).toBe(16 * 1024 * 1024);
    expect(channel.capabilities.media.maxPayloadBytes).toBe(WHATSAPP_MAX_PAYLOAD_BYTES);
    expect(channel.capabilities.interaction).toEqual({
      supportsButtons: true,
      supportsReactions: false,
      supportsThreads: false,
    });
    expect(channel.capabilities.rich).toEqual({ supportsEmbeds: false, supportsComponents: true });
  });

  it('requires a bot token (fail-closed constructor)', () => {
    const deps = makeDeps();
    expect(() => new WhatsAppChannel({ botToken: '' }, deps)).toThrow();
    expect(() => new WhatsAppChannel({ botToken: '   ' }, deps)).toThrow();
    expect(() => new WhatsAppChannel({ botToken: 'valid-token' }, deps)).not.toThrow();
  });

  it('resolves the sessionId in the whatsapp:${phoneNumber} format', () => {
    const { channel } = createHarness();
    expect(channel.resolveSessionId(createInboundMessage())).toBe(SESSION_ID);
    expect(channel.resolveSessionId(createInboundMessage({ from: ' 5522999999999 ' }))).toBe('whatsapp:5522999999999');
  });

  it('reports readiness tied to the lifecycle and the bound transport', async () => {
    const { channel } = createHarness();

    expect(channel.readiness()).toEqual({ channel: 'whatsapp', started: false, ready: false });
    await channel.start();
    expect(channel.readiness()).toEqual({ channel: 'whatsapp', started: true, ready: true });
    await channel.stop();
    expect(channel.readiness()).toEqual({ channel: 'whatsapp', started: false, ready: false });
  });

  it('verifies the userId (phone number) allowlist correctly', () => {
    const { channel } = createHarness();

    // No allowlist configured: open channel.
    expect(channel.isAuthorized(createInboundMessage())).toBe(true);
    expect(channel.isAuthorized(createInboundMessage({ from: '9999999999999' }))).toBe(true);

    // Configured allowlist: only listed phone numbers pass.
    const restricted = new WhatsAppChannel(
      { botToken: 'whatsapp-bot-token', allowedUserIds: [PHONE_NUMBER, '5522999999999'] },
      makeDeps(),
    );
    expect(restricted.isAuthorized(createInboundMessage())).toBe(true);
    expect(restricted.isAuthorized(createInboundMessage({ from: '9999999999999' }))).toBe(false);

    // Unresolvable phone number while restricted: fail-closed.
    expect(restricted.isAuthorized({ id: 'wamid.x', type: 'text' })).toBe(false);
  });

  it('blocks ingress when barrier.admit returns null (fail-closed)', async () => {
    const { channel, parseSurfaceInteraction, admit } = createHarness({ admitResult: null });
    const result = await channel.ingest(createInboundMessage());
    expect(result).toBeNull();
    expect(admit).toHaveBeenCalledTimes(1);
    expect(admit).toHaveBeenCalledWith(SESSION_ID, {
      toolName: 'whatsapp_ingress',
      surface: 'whatsapp',
    });
    expect(parseSurfaceInteraction).not.toHaveBeenCalled();
  });

  it('allows ingress when barrier.admit returns a valid admission', async () => {
    const admission = createAdmission();
    const event = createSemanticEvent();
    const { channel, parseSurfaceInteraction } = createHarness({
      admitResult: admission,
    });

    const result = await channel.ingest(createInboundMessage());

    expect(result).not.toBeNull();
    expect(result?.raw).toBe('continue a tarefa');
    expect(parseSurfaceInteraction).toHaveBeenCalledTimes(1);
    expect(parseSurfaceInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'whatsapp',
        raw: 'continue a tarefa',
        kindHint: 'text',
        actorId: PHONE_NUMBER,
        sessionId: SESSION_ID,
        metadata: expect.objectContaining({
          platform: 'whatsapp',
          phoneNumber: PHONE_NUMBER,
          userId: PHONE_NUMBER,
          messageId: 'wamid.original',
          messageType: 'text',
        }),
      }),
    );
    expect(admission.release).toHaveBeenCalled();
  });

  it('normalizes interactive button replies as callback interactions', async () => {
    const admission = createAdmission();
    const event = createSemanticEvent({ kind: 'callback', raw: 'approve:perm-1 Approve' });
    const { channel, parseSurfaceInteraction } = createHarness({ admitResult: admission });

    const result = await channel.ingest({
      from: PHONE_NUMBER,
      id: 'wamid.reply',
      type: 'interactive',
      interactive: { type: 'button', button_reply: { id: 'approve:perm-1', title: 'Approve' } },
    });

    expect(result?.raw).toBe('approve:perm-1 Approve');
    expect(parseSurfaceInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        raw: 'approve:perm-1 Approve',
        kindHint: 'callback',
      }),
    );
    expect(admission.release).toHaveBeenCalled();
  });

  it('normalizes interactive list replies as callback interactions', async () => {
    const { channel, parseSurfaceInteraction } = createHarness({ admitResult: createAdmission() });

    await channel.ingest({
      from: PHONE_NUMBER,
      id: 'wamid.list',
      type: 'interactive',
      interactive: { type: 'list', list_reply: { id: 'option-2', title: 'Session scope' } },
    });

    expect(parseSurfaceInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        raw: 'option-2 Session scope',
        kindHint: 'callback',
      }),
    );
  });

  it('normalizes quick-reply button payloads as callback interactions', async () => {
    const { channel, parseSurfaceInteraction } = createHarness({ admitResult: createAdmission() });

    await channel.ingest({
      from: PHONE_NUMBER,
      id: 'wamid.button',
      type: 'button',
      button: { text: 'Confirmar' },
    });

    expect(parseSurfaceInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        raw: 'Confirmar',
        kindHint: 'callback',
      }),
    );
  });

  it('blocks ingress for unauthorized actors before touching the barrier', async () => {
    const { channel, admit } = createHarness({
      config: { allowedUserIds: [PHONE_NUMBER] },
    });

    const result = await channel.ingest(createInboundMessage({ from: '9999999999999' }));

    expect(result).toBeNull();
    expect(admit).not.toHaveBeenCalled();
  });

  it('blocks ingress when the payload carries no phone number and no interaction (fail-closed)', async () => {
    const { channel, admit, parseSurfaceInteraction } = createHarness();

    expect(await channel.ingest(null)).toBeNull();
    expect(await channel.ingest({})).toBeNull();
    expect(await channel.ingest({ id: 'wamid.empty', type: 'text' })).toBeNull(); // no phone number
    expect(await channel.ingest({ from: PHONE_NUMBER, id: 'wamid.empty', type: 'text' })).toBeNull(); // no interaction
    expect(admit).not.toHaveBeenCalled();
    expect(parseSurfaceInteraction).not.toHaveBeenCalled();
  });

  it('splits long payloads into chunks of 4096 characters', () => {
    const { channel } = createHarness();

    const payload = 'a'.repeat(WHATSAPP_MESSAGE_MAX_LENGTH * 2 + 108);
    const chunks = channel.splitIntoChunks(payload);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(4096);
    expect(chunks[1]).toHaveLength(4096);
    expect(chunks[2]).toHaveLength(108);
    expect(chunks.join('')).toBe(payload);
    expect(chunks.every((chunk) => chunk.length <= 4096)).toBe(true);

    // Short payloads stay intact.
    expect(channel.splitIntoChunks('hello')).toEqual(['hello']);
    expect(channel.splitIntoChunks('a'.repeat(4096))).toEqual(['a'.repeat(4096)]);

    // Custom maxSize override.
    expect(channel.splitIntoChunks('abcdef', 2)).toEqual(['ab', 'cd', 'ef']);

    // Empty text produces no chunks.
    expect(channel.splitIntoChunks('')).toEqual([]);
  });

  it('sends long responses as sequential chunks through the transport', async () => {
    const { channel, sendMessage } = createHarness();
    const longText = 'z'.repeat(8_300);

    await channel.sendResponse(PHONE_NUMBER, {
      responseId: 'resp-1',
      text: longText,
      requiresConfirmation: false,
    });

    expect(sendMessage).toHaveBeenCalledTimes(3);
    expect(sendMessage.mock.calls[0]?.[0]).toBe(PHONE_NUMBER);
    expect(sendMessage.mock.calls[0]?.[1]).toHaveLength(4096);
    expect(sendMessage.mock.calls[0]?.[1]).toBe(longText.slice(0, 4096));
    expect(sendMessage.mock.calls[1]?.[1]).toBe(longText.slice(4096, 8192));
    expect(sendMessage.mock.calls[2]?.[1]).toBe(longText.slice(8192));
  });

  it('sends nothing when the response has no text', async () => {
    const { channel, sendMessage } = createHarness();
    await channel.sendResponse(PHONE_NUMBER, { responseId: 'resp-2', text: '', requiresConfirmation: false });
    await channel.sendResponse(PHONE_NUMBER, { responseId: 'resp-3', text: '   ', requiresConfirmation: false });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('requires a phoneNumber for sendResponse (fail-closed)', async () => {
    const { channel } = createHarness();
    await expect(
      channel.sendResponse('', { responseId: 'resp-4', text: 'hi', requiresConfirmation: false }),
    ).rejects.toThrow('phoneNumber');
  });

  it('converts runtime events into channel-scoped progress events without throwing', () => {
    const { channel, emit } = createHarness();

    channel.emitRuntimeEvent('agent.execution.started', { step: 'plan' });

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith(
      'agent.execution.started',
      expect.objectContaining({ step: 'plan', channel: 'whatsapp', surface: 'whatsapp' }),
    );

    // A missing event bus (structural mock) must never break the channel flow.
    const quiet = new WhatsAppChannel(
      { botToken: 'whatsapp-bot-token' },
      { ...makeDeps(), runtimeEventBus: null } as unknown as WhatsAppChannelDeps,
    );
    expect(() => quiet.emitRuntimeEvent('agent.execution.started', {})).not.toThrow();
  });

  it('runs the start/stop lifecycle idempotently', async () => {
    const { channel } = createHarness();

    expect(channel.isStarted()).toBe(false);
    await channel.start();
    expect(channel.isStarted()).toBe(true);

    // Idempotent start.
    await channel.start();
    expect(channel.isStarted()).toBe(true);

    await channel.stop();
    expect(channel.isStarted()).toBe(false);
    await channel.stop();
    expect(channel.isStarted()).toBe(false);
  });
});

describe('WhatsAppGateway webhook security (timing-safe, fail-closed)', () => {
  const originalEnv = process.env;
  const VERIFY_TOKEN = 'whatsapp-verify-token';
  const APP_SECRET = 'whatsapp-app-secret';
  let tmpRoot: string;
  let statusFile: string;
  let outboxDir: string;

  beforeAll(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-whatsapp-channel-'));
    statusFile = path.join(tmpRoot, 'runtime', 'status.json');
    outboxDir = path.join(tmpRoot, 'outbox');
  });

  afterAll(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    process.env = originalEnv;
  });

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.WHATSAPP_ENABLED = 'true';
    process.env.WHATSAPP_PROVIDER = 'cloud-api';
    process.env.WHATSAPP_PHONE_NUMBER_ID = 'phone-number-id';
    process.env.WHATSAPP_ACCESS_TOKEN = 'access-token';
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = VERIFY_TOKEN;
    process.env.WHATSAPP_APP_SECRET = APP_SECRET;
    process.env.WHATSAPP_STATUS_FILE = statusFile;
    process.env.WHATSAPP_OUTBOX_DIR = outboxDir;
  });

  function createGateway(broker?: unknown): WhatsAppGateway {
    return new WhatsAppGateway(
      (broker ?? { registerGateway: () => undefined, broadcast: async () => undefined, processMessage: vi.fn(async () => undefined) }) as never,
      {},
    );
  }

  function signPayload(secret: string, rawBody: string): string {
    return `sha256=${createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')}`;
  }

  const WEBHOOK_MESSAGE_BODY = {
    entry: [
      {
        changes: [
          {
            value: {
              messages: [
                {
                  from: PHONE_NUMBER,
                  id: 'wamid.secured',
                  type: 'text',
                  text: { body: 'signed ping' },
                },
              ],
            },
          },
        ],
      },
    ],
  };

  it('accepts the GET handshake with the correct verify token (timing-safe)', () => {
    const gateway = createGateway();
    const url = new URL(
      `https://zavorth.test/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=challenge-123`,
    );
    expect(gateway.handleWebhookVerification(url)).toEqual({
      statusCode: 200,
      textBody: 'challenge-123',
    });
  });

  it('rejects a forged verify token on the GET handshake (fail-closed)', () => {
    const gateway = createGateway();
    const url = new URL(
      `https://zavorth.test/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong-token&hub.challenge=challenge-123`,
    );
    expect(gateway.handleWebhookVerification(url)).toEqual({
      statusCode: 403,
      textBody: 'forbidden',
    });
  });

  it('rejects the GET handshake when hub.mode is not subscribe', () => {
    const gateway = createGateway();
    const url = new URL(
      `https://zavorth.test/api/webhooks/whatsapp?hub.mode=other&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=challenge-123`,
    );
    expect(gateway.handleWebhookVerification(url)).toEqual({
      statusCode: 403,
      textBody: 'forbidden',
    });
  });

  it('rejects the GET handshake when the verify token is not configured (fail-closed)', () => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = '';
    const gateway = createGateway();
    const url = new URL(
      `https://zavorth.test/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=challenge-123`,
    );
    const result = gateway.handleWebhookVerification(url);
    expect(result.statusCode).toBe(503);
  });

  it('accepts a POST with a valid X-Hub-Signature-256 and dispatches the message', async () => {
    const broker = { registerGateway: () => undefined, broadcast: async () => undefined, processMessage: vi.fn(async () => undefined) };
    const gateway = createGateway(broker);
    const rawBody = JSON.stringify(WEBHOOK_MESSAGE_BODY);

    const result = await gateway.handleWebhookEvent({
      headers: { 'x-hub-signature-256': signPayload(APP_SECRET, rawBody) },
      rawBody,
      body: WEBHOOK_MESSAGE_BODY,
    });

    expect(result.statusCode).toBe(200);
    expect(result.body).toEqual({ ok: true, accepted: true, received: 1, processed: 1 });
    expect(broker.processMessage).toHaveBeenCalledTimes(1);
    expect(broker.processMessage.mock.calls[0]?.[0]).toMatchObject({
      platform: 'whatsapp',
      userId: PHONE_NUMBER,
      rawText: 'signed ping',
    });
  });

  it('rejects a POST with a forged signature (HMAC computed with the wrong secret)', async () => {
    const broker = { registerGateway: () => undefined, broadcast: async () => undefined, processMessage: vi.fn(async () => undefined) };
    const gateway = createGateway(broker);
    const rawBody = JSON.stringify(WEBHOOK_MESSAGE_BODY);

    const result = await gateway.handleWebhookEvent({
      headers: { 'x-hub-signature-256': signPayload('wrong-secret', rawBody) },
      rawBody,
      body: WEBHOOK_MESSAGE_BODY,
    });

    expect(result.statusCode).toBe(401);
    expect(broker.processMessage).not.toHaveBeenCalled();
  });

  it('rejects a POST whose signature header is missing (fail-closed)', async () => {
    const broker = { registerGateway: () => undefined, broadcast: async () => undefined, processMessage: vi.fn(async () => undefined) };
    const gateway = createGateway(broker);
    const rawBody = JSON.stringify(WEBHOOK_MESSAGE_BODY);

    const result = await gateway.handleWebhookEvent({
      headers: {},
      rawBody,
      body: WEBHOOK_MESSAGE_BODY,
    });

    expect(result.statusCode).toBe(401);
    expect(broker.processMessage).not.toHaveBeenCalled();
  });

  it('rejects a POST with an empty raw body (fail-closed)', async () => {
    const gateway = createGateway();
    const result = await gateway.handleWebhookEvent({
      headers: { 'x-hub-signature-256': signPayload(APP_SECRET, '') },
      rawBody: '',
      body: {},
    });

    expect(result.statusCode).toBe(400);
  });

  it('rejects HTTP POSTs when the app secret is not configured (fail-closed)', async () => {
    process.env.WHATSAPP_APP_SECRET = '';
    const broker = { registerGateway: () => undefined, broadcast: async () => undefined, processMessage: vi.fn(async () => undefined) };
    const gateway = createGateway(broker);
    const rawBody = JSON.stringify(WEBHOOK_MESSAGE_BODY);

    const result = await gateway.handleWebhookEvent({
      headers: { 'x-hub-signature-256': signPayload('anything', rawBody) },
      rawBody,
      body: WEBHOOK_MESSAGE_BODY,
    });

    expect(result.statusCode).toBe(503);
    expect(broker.processMessage).not.toHaveBeenCalled();
  });

  it('keeps internal (non-HTTP) ingestion signature-free: the poller/simulation path still works', async () => {
    const broker = { registerGateway: () => undefined, broadcast: async () => undefined, processMessage: vi.fn(async () => undefined) };
    const gateway = createGateway(broker);

    const result = await gateway.handleWebhookEvent({ body: WEBHOOK_MESSAGE_BODY });

    expect(result.statusCode).toBe(200);
    expect(result.body).toEqual({ ok: true, accepted: true, received: 1, processed: 1 });
    expect(broker.processMessage).toHaveBeenCalledTimes(1);
  });
});

/** Builds a fresh fully-mocked deps record for extra channel instances. */
function makeDeps(): WhatsAppChannelDeps {
  const parseSurfaceInteraction = vi.fn().mockReturnValue(null);
  const receiveCanonicalEvent = vi.fn().mockResolvedValue({ handled: true, status: 'success' });
  const sendReply = vi
    .fn()
    .mockResolvedValue({ ok: true, channelId: 'whatsapp', status: 'delivered', timestamp: new Date().toISOString() });
  const admit = vi.fn().mockResolvedValue(null);
  const emit = vi.fn();
  const sendMessage = vi.fn().mockResolvedValue({ messageId: '1' });
  const uploadFile = vi.fn().mockResolvedValue({ messageId: '2' });
  return {
    surfaceOps: { parseSurfaceInteraction } as unknown as WhatsAppChannelDeps['surfaceOps'],
    centralRuntime: { receiveCanonicalEvent, sendReply } as unknown as WhatsAppChannelDeps['centralRuntime'],
    barrier: { admit } as unknown as WhatsAppChannelDeps['barrier'],
    runtimeEventBus: { emit } as unknown as WhatsAppChannelDeps['runtimeEventBus'],
    transport: { sendMessage, uploadFile },
  } as unknown as WhatsAppChannelDeps;
}
