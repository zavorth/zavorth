import { describe, it, expect, jest } from '@jest/globals';
const vi = jest;
type Mock = ReturnType<typeof jest.fn>;
import type { ActionAdmission } from '../../../../../../src/domain/agent-control/AgentActionBarrier.js';
import type { ChannelSemanticInteractionEvent } from '../../../../../../src/domain/channels/application/surface-ports/ChannelSurfaceOpsPort.js';
import {
  TelegramChannel,
  TELEGRAM_MESSAGE_MAX_LENGTH,
  TELEGRAM_MIN_EDIT_INTERVAL_MS,
  TELEGRAM_MAX_PAYLOAD_BYTES,
  TELEGRAM_WEBHOOK_SECRET_HEADER,
  validateWebhookSecret,
  type TelegramChannelConfig,
  type TelegramChannelDeps,
  type TelegramTransportApi,
} from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/TelegramChannel.js';

/**
 * TelegramChannel — Phase C1 isolated construction suite.
 *
 * All external boundaries are mocked: the grammy Bot/Api surface through the
 * injected transport, and the core-owned dependencies (surfaceOps,
 * centralRuntime, barrier, runtimeEventBus) through vi.fn() doubles.
 */

function createAdmission(): ActionAdmission {
  const controller = new AbortController();
  return {
    signal: controller.signal,
    toolName: 'telegram_ingress',
    surface: 'telegram',
    release: vi.fn(),
  };
}

function createTelegramUpdate(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    chat: { id: 123456, type: 'private' },
    from: { id: 42, username: 'tester' },
    message: { message_id: 999, text: '/start' },
    callbackQuery: null,
    ...overrides,
  };
}

function createSemanticEvent(
  overrides: Partial<ChannelSemanticInteractionEvent> = {},
): ChannelSemanticInteractionEvent {
  return {
    version: 'semantic-interaction/v1',
    surface: 'telegram',
    kind: 'command',
    controlId: null,
    optionId: null,
    approvalId: null,
    choice: null,
    action: 'unknown',
    raw: '/start',
    actorId: '42',
    sessionId: 'telegram:123456',
    ...overrides,
  };
}

interface HarnessOptions {
  config?: Partial<TelegramChannelConfig>;
  admitResult?: ActionAdmission | null;
  parseResult?: ChannelSemanticInteractionEvent | null;
  sendMessage?: Mock;
}

interface Harness {
  channel: TelegramChannel;
  deps: TelegramChannelDeps;
  parseSurfaceInteraction: Mock;
  admit: Mock;
  emit: Mock;
  receiveCanonicalEvent: Mock;
  sendReply: Mock;
  sendMessage: Mock;
  transportStart: Mock;
  transportStop: Mock;
}

function createHarness(options: HarnessOptions = {}): Harness {
  const parseSurfaceInteraction = vi.fn().mockReturnValue(options.parseResult ?? null);
  const receiveCanonicalEvent = vi.fn().mockResolvedValue({ handled: true, status: 'success' });
  const sendReply = vi
    .fn()
    .mockResolvedValue({ ok: true, channelId: 'telegram', status: 'delivered', timestamp: new Date().toISOString() });
  const admit = vi.fn().mockResolvedValue(options.admitResult ?? null);
  const emit = vi.fn();
  const sendMessage = options.sendMessage ?? vi.fn().mockResolvedValue({ messageId: 'msg-1' });
  const transportStart = vi.fn().mockResolvedValue(undefined);
  const transportStop = vi.fn().mockResolvedValue(undefined);
  const transport: TelegramTransportApi = {
    start: transportStart as unknown as TelegramTransportApi['start'],
    stop: transportStop as unknown as TelegramTransportApi['stop'],
    sendMessage: sendMessage as unknown as TelegramTransportApi['sendMessage'],
  };
  const deps: TelegramChannelDeps = {
    surfaceOps: { parseSurfaceInteraction: parseSurfaceInteraction as never },
    centralRuntime: { receiveCanonicalEvent: receiveCanonicalEvent as never, sendReply: sendReply as never },
    barrier: { admit: admit as never },
    runtimeEventBus: { emit: emit as never },
    transport,
  };
  const channel = new TelegramChannel(
    { botToken: 'test-bot-token', ...options.config },
    deps,
  );
  return {
    channel,
    deps,
    parseSurfaceInteraction,
    admit,
    emit,
    receiveCanonicalEvent,
    sendReply,
    sendMessage,
    transportStart,
    transportStop,
  };
}

describe('TelegramWebhookSecretValidator', () => {
  const SECRET = 'zavorth-webhook-secret';
  const BODY = JSON.stringify({ update_id: 1, message: { message_id: 10, text: 'hi' } });

  it('accepts a legitimate secret token (timingSafeEqual with the correct token)', () => {
    const headers = new Headers({ 'X-Telegram-Bot-Api-Secret-Token': SECRET });
    expect(validateWebhookSecret(headers, SECRET, BODY)).toBe(true);
  });

  it('rejects a forged secret token (timingSafeEqual with the wrong token)', () => {
    const headers = new Headers({ 'X-Telegram-Bot-Api-Secret-Token': 'forged-token' });
    expect(validateWebhookSecret(headers, SECRET, BODY)).toBe(false);
  });

  it('rejects when the header is absent (fail-closed)', () => {
    const headers = new Headers({});
    expect(validateWebhookSecret(headers, SECRET, BODY)).toBe(false);
    expect(validateWebhookSecret(new Headers({ [TELEGRAM_WEBHOOK_SECRET_HEADER]: '' }), SECRET, BODY)).toBe(false);
  });

  it('rejects when the body is empty (fail-closed)', () => {
    const headers = new Headers({ 'X-Telegram-Bot-Api-Secret-Token': SECRET });
    expect(validateWebhookSecret(headers, SECRET, '')).toBe(false);
    expect(validateWebhookSecret(headers, '', BODY)).toBe(false);
  });
});

describe('TelegramChannel', () => {
  it('declares the canonical capability manifest', () => {
    const { channel } = createHarness();
    expect(channel.capabilities.pacing.streamMode).toBe('draft');
    expect(channel.capabilities.pacing.minEditIntervalMs).toBe(800);
    expect(channel.capabilities.pacing.minEditIntervalMs).toBe(TELEGRAM_MIN_EDIT_INTERVAL_MS);
    expect(channel.capabilities.text.maxMessageLength).toBe(4096);
    expect(channel.capabilities.text.maxMessageLength).toBe(TELEGRAM_MESSAGE_MAX_LENGTH);
    expect(channel.capabilities.text.supportsMarkdown).toBe(true);
    expect(channel.capabilities.media.supportedTypes).toEqual(['image', 'audio', 'video', 'document']);
    expect(channel.capabilities.media.maxPayloadBytes).toBe(20 * 1024 * 1024);
    expect(channel.capabilities.media.maxPayloadBytes).toBe(TELEGRAM_MAX_PAYLOAD_BYTES);
    expect(channel.capabilities.interaction).toEqual({
      supportsButtons: true,
      supportsReactions: true,
      supportsThreads: true,
    });
  });

  it('requires a bot token (fail-closed constructor)', () => {
    const { deps } = createHarness();
    expect(() => new TelegramChannel({ botToken: '' }, deps)).toThrow();
    expect(() => new TelegramChannel({ botToken: '   ' }, deps)).toThrow();
  });

  it('resolves the sessionId in the telegram:${chatId} format', () => {
    const { channel } = createHarness();
    expect(channel.resolveSessionId(createTelegramUpdate())).toBe('telegram:123456');
    expect(
      channel.resolveSessionId({
        callbackQuery: {
          id: 'cq-1',
          data: 'approve:1',
          from: { id: 42 },
          message: { message_id: 55, chat: { id: 777, type: 'private' } },
        },
      }),
    ).toBe('telegram:777');
  });

  it('verifies the userId allowlist correctly', () => {
    const { deps } = createHarness();

    // No allowlist configured: open channel.
    const open = new TelegramChannel({ botToken: 't' }, deps);
    expect(open.isAuthorized(createTelegramUpdate())).toBe(true);
    expect(open.isAuthorized(createTelegramUpdate({ from: { id: 999, username: 'stranger' } }))).toBe(true);

    // Empty allowlist array: still open (no restrictions declared).
    const emptyList = new TelegramChannel({ botToken: 't', allowedUserIds: [] }, deps);
    expect(emptyList.isAuthorized(createTelegramUpdate({ from: { id: 999 } }))).toBe(true);

    // Configured allowlist: only listed user ids pass.
    const restricted = new TelegramChannel({ botToken: 't', allowedUserIds: ['42', '7'] }, deps);
    expect(restricted.isAuthorized(createTelegramUpdate())).toBe(true);
    expect(restricted.isAuthorized(createTelegramUpdate({ from: { id: 999 } }))).toBe(false);
    expect(
      restricted.isAuthorized({ callbackQuery: { from: { id: 7 }, message: { chat: { id: 123456 } } } }),
    ).toBe(true);

    // Unresolvable user id while restricted: fail-closed.
    expect(restricted.isAuthorized({ chat: { id: 123456, type: 'private' } })).toBe(false);
  });

  it('blocks ingress when barrier.admit returns null (fail-closed)', async () => {
    const { channel, parseSurfaceInteraction, admit } = createHarness({ admitResult: null });
    const result = await channel.ingest(createTelegramUpdate());
    expect(result).toBeNull();
    expect(admit).toHaveBeenCalledTimes(1);
    expect(admit).toHaveBeenCalledWith('telegram:123456', {
      toolName: 'telegram_ingress',
      surface: 'telegram',
    });
    expect(parseSurfaceInteraction).not.toHaveBeenCalled();
  });

  it('allows ingress when barrier.admit returns a valid admission', async () => {
    const admission = createAdmission();
    const event = createSemanticEvent();
    const { channel, parseSurfaceInteraction } = createHarness({
      admitResult: admission,
      parseResult: event,
    });

    const result = await channel.ingest(createTelegramUpdate());

    expect(result).toBe(event);
    expect(parseSurfaceInteraction).toHaveBeenCalledTimes(1);
    expect(parseSurfaceInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'telegram',
        raw: '/start',
        kindHint: 'text',
        actorId: '42',
        sessionId: 'telegram:123456',
        metadata: expect.objectContaining({ chatId: '123456', messageId: '999', chatType: 'private' }),
      }),
    );
    expect(admission.release).toHaveBeenCalled();
  });

  it('blocks ingress for unauthorized actors before touching the barrier', async () => {
    const event = createSemanticEvent();
    const { channel, admit } = createHarness({
      config: { allowedUserIds: ['42'] },
      admitResult: createAdmission(),
      parseResult: event,
    });

    const result = await channel.ingest(createTelegramUpdate({ from: { id: 999 } }));

    expect(result).toBeNull();
    expect(admit).not.toHaveBeenCalled();
  });

  it('blocks ingress when the update carries no chat and no text (fail-closed)', async () => {
    const { channel, admit, parseSurfaceInteraction } = createHarness({
      admitResult: createAdmission(),
      parseResult: createSemanticEvent(),
    });

    expect(await channel.ingest(null)).toBeNull();
    expect(await channel.ingest({})).toBeNull();
    expect(await channel.ingest({ chat: { id: 123456 } })).toBeNull(); // no interaction payload
    expect(admit).not.toHaveBeenCalled();
    expect(parseSurfaceInteraction).not.toHaveBeenCalled();
  });

  it('splits long payloads into chunks of 4096 characters', () => {
    const { channel } = createHarness();

    const payload = 'a'.repeat(TELEGRAM_MESSAGE_MAX_LENGTH * 2 + 100);
    const chunks = channel.splitIntoChunks(payload);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(4096);
    expect(chunks[1]).toHaveLength(4096);
    expect(chunks[2]).toHaveLength(100);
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
    const longText = 'z'.repeat(5000);

    await channel.sendResponse('123456', {
      responseId: 'resp-1',
      text: longText,
      requiresConfirmation: false,
    });

    expect(sendMessage).toHaveBeenCalledTimes(2);
    const firstCall = sendMessage.mock.calls[0];
    const secondCall = sendMessage.mock.calls[1];
    expect(firstCall?.[0]).toBe('123456');
    expect(firstCall?.[1]).toHaveLength(4096);
    expect(firstCall?.[1]).toBe(longText.slice(0, 4096));
    expect(firstCall?.[2]).toEqual({ parseMode: 'Markdown' });
    expect(secondCall?.[1]).toHaveLength(904);
    expect(secondCall?.[1]).toBe(longText.slice(4096));
  });

  it('falls back to plain text when Markdown delivery fails (deliverability first)', async () => {
    const sendMessage = vi
      .fn()
      .mockRejectedValueOnce(new Error("Bad Request: can't parse entities"))
      .mockResolvedValue({ messageId: 'msg-1' });
    const { channel } = createHarness({ sendMessage });

    await channel.sendResponse('123456', {
      responseId: 'resp-2',
      text: 'broken ** markdown',
      requiresConfirmation: false,
    });

    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage.mock.calls[0]?.[2]).toEqual({ parseMode: 'Markdown' });
    expect(sendMessage.mock.calls[1]?.[2]).toEqual({ parseMode: null });
  });

  it('sends nothing when the response has no text', async () => {
    const { channel, sendMessage } = createHarness();
    await channel.sendResponse('123456', { responseId: 'resp-3', text: '', requiresConfirmation: false });
    await channel.sendResponse('123456', { responseId: 'resp-4', text: '   ', requiresConfirmation: false });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('requires a chatId for sendResponse (fail-closed)', async () => {
    const { channel } = createHarness();
    await expect(
      channel.sendResponse('', { responseId: 'resp-5', text: 'hi', requiresConfirmation: false }),
    ).rejects.toThrow('chatId');
  });

  it('converts runtime events into channel-scoped progress events', () => {
    const { channel, emit } = createHarness();

    channel.emitRuntimeEvent('agent.execution.started', { step: 'plan' });

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith(
      'agent.execution.started',
      expect.objectContaining({ step: 'plan', channel: 'telegram', surface: 'telegram' }),
    );

    // A missing event bus must never break the channel flow.
    const { deps, emit: quietEmit } = createHarness();
    const quiet = new TelegramChannel({ botToken: 't' }, { ...deps, runtimeEventBus: null });
    expect(() => quiet.emitRuntimeEvent('agent.execution.started', {})).not.toThrow();
    expect(quietEmit).not.toHaveBeenCalled();
  });

  it('validates inbound webhook requests against the configured secret (fail-closed)', () => {
    const { deps } = createHarness();
    const secured = new TelegramChannel({ botToken: 't', webhookSecretToken: 's3cret' }, deps);

    const goodHeaders = new Headers({ 'X-Telegram-Bot-Api-Secret-Token': 's3cret' });
    const badHeaders = new Headers({ 'X-Telegram-Bot-Api-Secret-Token': 'nope' });
    const body = JSON.stringify({ update_id: 7 });

    expect(secured.validateWebhookRequest(goodHeaders, body)).toBe(true);
    expect(secured.validateWebhookRequest(badHeaders, body)).toBe(false);
    expect(secured.validateWebhookRequest(goodHeaders, '')).toBe(false);

    // No webhook secret configured: every request is rejected (fail-closed).
    const unsecured = new TelegramChannel({ botToken: 't' }, deps);
    expect(unsecured.validateWebhookRequest(goodHeaders, body)).toBe(false);
  });

  it('starts and stops through the injected transport lifecycle', async () => {
    const { channel, transportStart, transportStop } = createHarness();

    expect(channel.isStarted()).toBe(false);
    await channel.start();
    expect(channel.isStarted()).toBe(true);
    expect(transportStart).toHaveBeenCalledTimes(1);

    // Idempotent start.
    await channel.start();
    expect(transportStart).toHaveBeenCalledTimes(1);

    await channel.stop();
    expect(channel.isStarted()).toBe(false);
    expect(transportStop).toHaveBeenCalledTimes(1);
  });
});
