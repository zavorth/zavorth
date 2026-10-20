import { describe, it, expect, jest } from '@jest/globals';
const vi = jest;
import { createHmac } from 'node:crypto';
import type { ActionAdmission } from '../../../../../../src/domain/agent-control/AgentActionBarrier.js';
import type { ChannelSemanticInteractionEvent } from '../../../../../../src/domain/channels/application/surface-ports/ChannelSurfaceOpsPort.js';
import {
  SlackChannel,
  SLACK_MESSAGE_MAX_LENGTH,
  SLACK_MIN_EDIT_INTERVAL_MS,
  SLACK_MAX_PAYLOAD_BYTES,
  SLACK_SIGNATURE_HEADER,
  SLACK_REQUEST_TIMESTAMP_HEADER,
  validateSlackWebhookSignature,
  type SlackChannelConfig,
  type SlackChannelDeps,
} from '../../../../../../src/domain/channels/infrastructure/plugins/slack/SlackChannel.js';

/**
 * SlackChannel â€” Phase C4.2 canonical construction suite.
 *
 * All external boundaries are mocked: the Slack HTTP transport through the
 * injected SlackTransportApi, and the core-owned dependencies (surfaceOps,
 * centralRuntime, barrier, runtimeEventBus) through vi.fn() doubles.
 */

const SIGNING_SECRET = 'zavorth-slack-signing-secret';
const BODY = JSON.stringify({
  token: 'verification-token',
  event: { channel: 'C123456', user: 'U42', text: 'hello from slack' },
});

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function signSlackBody(signingSecret: string, timestampSeconds: number, body: string): string {
  const basestring = `v0:${timestampSeconds}:${body}`;
  return `v0=${createHmac('sha256', signingSecret).update(basestring).digest('hex')}`;
}

function buildSlackHeaders(signature: string, timestampSeconds: number): Headers {
  return new Headers({
    'X-Slack-Signature': signature,
    'X-Slack-Request-Timestamp': String(timestampSeconds),
  });
}

function createAdmission(): ActionAdmission {
  const controller = new AbortController();
  return {
    signal: controller.signal,
    toolName: 'slack_ingress',
    surface: 'slack',
    release: vi.fn(),
  };
}

function createSlackEventPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    team_id: 'T0001',
    event: {
      channel: 'C123456',
      user: 'U42',
      text: '/remind list',
      ts: '1712345678.001',
      event_id: 'Ev0001',
    },
    ...overrides,
  };
}

function createSemanticEvent(
  overrides: Partial<ChannelSemanticInteractionEvent> = {},
): ChannelSemanticInteractionEvent {
  return {
    version: 'semantic-interaction/v1',
    surface: 'slack',
    kind: 'command',
    controlId: null,
    optionId: null,
    approvalId: null,
    choice: null,
    action: 'unknown',
    raw: '/remind list',
    actorId: 'U42',
    sessionId: 'slack:C123456',
    ...overrides,
  };
}

interface HarnessOptions {
  config?: Partial<SlackChannelConfig>;
  admitResult?: ActionAdmission | null;
  parseResult?: ChannelSemanticInteractionEvent | null;
}

interface Harness {
  channel: SlackChannel;
  parseSurfaceInteraction: ReturnType<typeof vi.fn>;
  admit: ReturnType<typeof vi.fn>;
  emit: ReturnType<typeof vi.fn>;
  sendMessage: ReturnType<typeof vi.fn>;
  updateMessage: ReturnType<typeof vi.fn>;
  uploadFile: ReturnType<typeof vi.fn>;
}

function createHarness(options: HarnessOptions = {}): Harness {
  const parseSurfaceInteraction = vi.fn().mockReturnValue(options.parseResult ?? null);
  const receiveCanonicalEvent = vi.fn().mockResolvedValue({ handled: true, status: 'success' });
  const sendReply = vi
    .fn()
    .mockResolvedValue({ ok: true, channelId: 'slack', status: 'delivered', timestamp: new Date().toISOString() });
  const admit = vi.fn().mockResolvedValue(options.admitResult ?? null);
  const emit = vi.fn();
  const sendMessage = vi.fn().mockResolvedValue({ messageId: '1712345678.002', threadTs: null });
  const updateMessage = vi.fn().mockResolvedValue(undefined);
  const uploadFile = vi.fn().mockResolvedValue({ fileId: 'F0001' });
  const deps = {
    surfaceOps: { parseSurfaceInteraction },
    centralRuntime: { receiveCanonicalEvent, sendReply },
    barrier: { admit },
    runtimeEventBus: { emit },
    transport: { sendMessage, updateMessage, uploadFile },
  } as unknown as SlackChannelDeps;
  const channel = new SlackChannel(
    { botToken: 'xoxb-test-token', ...options.config },
    deps,
  );
  return {
    channel,
    parseSurfaceInteraction,
    admit,
    emit,
    sendMessage,
    updateMessage,
    uploadFile,
  };
}

describe('validateSlackWebhookSignature', () => {
  it('accepts a valid v0 signature with a recent timestamp', () => {
    const timestamp = nowSeconds() - 30;
    const headers = buildSlackHeaders(signSlackBody(SIGNING_SECRET, timestamp, BODY), timestamp);
    expect(validateSlackWebhookSignature(headers, SIGNING_SECRET, BODY)).toBe(true);
  });

  it('rejects a forged signature (HMAC computed with the wrong secret)', () => {
    const timestamp = nowSeconds() - 30;
    const headers = buildSlackHeaders(signSlackBody('wrong-secret', timestamp, BODY), timestamp);
    expect(validateSlackWebhookSignature(headers, SIGNING_SECRET, BODY)).toBe(false);
  });

  it('rejects a signature computed over a different body', () => {
    const timestamp = nowSeconds() - 30;
    const headers = buildSlackHeaders(signSlackBody(SIGNING_SECRET, timestamp, 'other-body'), timestamp);
    expect(validateSlackWebhookSignature(headers, SIGNING_SECRET, BODY)).toBe(false);
  });

  it('rejects an expired timestamp (> 5 minutes) even with a valid HMAC (replay protection)', () => {
    const timestamp = nowSeconds() - 600;
    const headers = buildSlackHeaders(signSlackBody(SIGNING_SECRET, timestamp, BODY), timestamp);
    expect(validateSlackWebhookSignature(headers, SIGNING_SECRET, BODY)).toBe(false);
  });

  it('rejects when the signature header is absent (fail-closed)', () => {
    const timestamp = nowSeconds() - 30;
    const headers = new Headers({ 'X-Slack-Request-Timestamp': String(timestamp) });
    expect(validateSlackWebhookSignature(headers, SIGNING_SECRET, BODY)).toBe(false);
    expect(
      validateSlackWebhookSignature(
        new Headers({ [SLACK_SIGNATURE_HEADER]: '' }),
        SIGNING_SECRET,
        BODY,
      ),
    ).toBe(false);
  });

  it('rejects when the timestamp header is absent or invalid (fail-closed)', () => {
    const timestamp = nowSeconds() - 30;
    const signature = signSlackBody(SIGNING_SECRET, timestamp, BODY);
    expect(
      validateSlackWebhookSignature(
        new Headers({ [SLACK_SIGNATURE_HEADER]: signature }),
        SIGNING_SECRET,
        BODY,
      ),
    ).toBe(false);
    expect(
      validateSlackWebhookSignature(
        new Headers({ [SLACK_SIGNATURE_HEADER]: signature, [SLACK_REQUEST_TIMESTAMP_HEADER]: 'not-a-number' }),
        SIGNING_SECRET,
        BODY,
      ),
    ).toBe(false);
  });

  it('rejects an empty body or an empty signing secret (fail-closed)', () => {
    const timestamp = nowSeconds() - 30;
    const headers = buildSlackHeaders(signSlackBody(SIGNING_SECRET, timestamp, BODY), timestamp);
    expect(validateSlackWebhookSignature(headers, SIGNING_SECRET, '')).toBe(false);
    expect(validateSlackWebhookSignature(headers, '', BODY)).toBe(false);
  });
});

describe('SlackChannel', () => {
  it('declares the canonical capability manifest', () => {
    const { channel } = createHarness();
    expect(channel.capabilities.pacing.streamMode).toBe('draft');
    expect(channel.capabilities.pacing.minEditIntervalMs).toBe(1000);
    expect(channel.capabilities.pacing.minEditIntervalMs).toBe(SLACK_MIN_EDIT_INTERVAL_MS);
    expect(channel.capabilities.text.maxMessageLength).toBe(40000);
    expect(channel.capabilities.text.maxMessageLength).toBe(SLACK_MESSAGE_MAX_LENGTH);
    expect(channel.capabilities.text.supportsMarkdown).toBe(true);
    expect(channel.capabilities.media.supportedTypes).toEqual(['image', 'audio', 'video', 'document']);
    expect(channel.capabilities.media.maxPayloadBytes).toBe(1024 * 1024 * 1024);
    expect(channel.capabilities.media.maxPayloadBytes).toBe(SLACK_MAX_PAYLOAD_BYTES);
    expect(channel.capabilities.interaction).toEqual({
      supportsButtons: true,
      supportsReactions: true,
      supportsThreads: true,
    });
    expect(channel.capabilities.rich).toEqual({ supportsBlocks: true, supportsEmbeds: false });
  });

  it('requires a bot token (fail-closed constructor)', () => {
    const deps = makeDeps();
    expect(() => new SlackChannel({ botToken: '' }, deps)).toThrow();
    expect(() => new SlackChannel({ botToken: '   ' }, deps)).toThrow();
    expect(() => new SlackChannel({ botToken: 'xoxb-token' }, deps)).not.toThrow();
  });

  it('resolves the sessionId in the slack:${channelId} format', () => {
    const { channel } = createHarness();
    expect(channel.resolveSessionId(createSlackEventPayload())).toBe('slack:C123456');
    // Slash command payload form.
    expect(
      channel.resolveSessionId({ channel_id: 'C777', user_id: 'U42', command: '/task', text: 'do it' }),
    ).toBe('slack:C777');
    // Interactivity payload form (object channel/user shapes).
    expect(
      channel.resolveSessionId({ channel: { id: 'C999' }, user: { id: 'U42' }, actions: [] }),
    ).toBe('slack:C999');
  });

  it('verifies the userId allowlist correctly', () => {
    const { channel } = createHarness();

    // No allowlist configured: open channel.
    expect(channel.isAuthorized(createSlackEventPayload())).toBe(true);
    expect(channel.isAuthorized({ event: { channel: 'C1', user: 'U999', text: 'hi' } })).toBe(true);

    // Configured allowlist: only listed user ids pass.
    const restricted = new SlackChannel(
      { botToken: 'xoxb-test-token', allowedUserIds: ['U42', 'U7'] },
      makeDeps(),
    );
    expect(restricted.isAuthorized(createSlackEventPayload())).toBe(true);
    expect(restricted.isAuthorized({ event: { channel: 'C1', user: 'U999', text: 'hi' } })).toBe(false);
    expect(restricted.isAuthorized({ user_id: 'U7', channel_id: 'C2', text: 'hi' })).toBe(true);

    // Unresolvable user id while restricted: fail-closed.
    expect(restricted.isAuthorized({ channel_id: 'C1' })).toBe(false);
  });

  it('blocks ingress when barrier.admit returns null (fail-closed)', async () => {
    const { channel, parseSurfaceInteraction, admit } = createHarness({ admitResult: null });
    const result = await channel.ingest(createSlackEventPayload());
    expect(result).toBeNull();
    expect(admit).toHaveBeenCalledTimes(1);
    expect(admit).toHaveBeenCalledWith('slack:C123456', {
      toolName: 'slack_ingress',
      surface: 'slack',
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

    const result = await channel.ingest(createSlackEventPayload());

    expect(result).toBe(event);
    expect(parseSurfaceInteraction).toHaveBeenCalledTimes(1);
    expect(parseSurfaceInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'slack',
        raw: '/remind list',
        kindHint: 'text',
        actorId: 'U42',
        sessionId: 'slack:C123456',
        metadata: expect.objectContaining({
          channelId: 'C123456',
          userId: 'U42',
          messageId: '1712345678.001',
          platform: 'slack',
        }),
      }),
    );
    expect(admission.release).toHaveBeenCalled();
  });

  it('normalizes block-action interactivity payloads as callback interactions', async () => {
    const admission = createAdmission();
    const event = createSemanticEvent({
      kind: 'callback',
      raw: 'approve:perm-1',
      action: 'approve',
      controlId: 'approve_btn',
    });
    const { channel, parseSurfaceInteraction } = createHarness({
      admitResult: admission,
      parseResult: event,
    });

    const result = await channel.ingest({
      channel: { id: 'C999' },
      user: { id: 'U42' },
      actions: [{ action_id: 'approve_btn', block_id: 'b1', value: 'approve:perm-1' }],
    });

    expect(result).toBe(event);
    expect(parseSurfaceInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'slack',
        raw: 'approve:perm-1',
        kindHint: 'callback',
        actorId: 'U42',
        sessionId: 'slack:C999',
        metadata: expect.objectContaining({ actionId: 'approve_btn', channelId: 'C999' }),
      }),
    );
    expect(admission.release).toHaveBeenCalled();
  });

  it('normalizes slash command payloads with the command prefix', async () => {
    const admission = createAdmission();
    const event = createSemanticEvent({ raw: '/task do the thing', sessionId: 'slack:C777' });
    const { channel, parseSurfaceInteraction } = createHarness({
      admitResult: admission,
      parseResult: event,
    });

    const result = await channel.ingest({
      channel_id: 'C777',
      user_id: 'U42',
      team_id: 'T0001',
      command: '/task',
      text: 'do the thing',
    });

    expect(result).toBe(event);
    expect(parseSurfaceInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        raw: '/task do the thing',
        kindHint: 'text',
        sessionId: 'slack:C777',
        metadata: expect.objectContaining({ command: '/task', channelId: 'C777' }),
      }),
    );
  });

  it('blocks ingress for unauthorized actors before touching the barrier', async () => {
    const event = createSemanticEvent();
    const { channel, admit } = createHarness({
      config: { allowedUserIds: ['U42'] },
      admitResult: createAdmission(),
      parseResult: event,
    });

    const result = await channel.ingest({ event: { channel: 'C1', user: 'U999', text: 'hi' } });

    expect(result).toBeNull();
    expect(admit).not.toHaveBeenCalled();
  });

  it('blocks ingress when the payload carries no channel and no text (fail-closed)', async () => {
    const { channel, admit, parseSurfaceInteraction } = createHarness({
      admitResult: createAdmission(),
      parseResult: createSemanticEvent(),
    });

    expect(await channel.ingest(null)).toBeNull();
    expect(await channel.ingest({})).toBeNull();
    expect(await channel.ingest({ event: { channel: 'C123456' } })).toBeNull(); // no interaction payload
    expect(await channel.ingest({ team_id: 'T0001' })).toBeNull(); // no channel
    expect(admit).not.toHaveBeenCalled();
    expect(parseSurfaceInteraction).not.toHaveBeenCalled();
  });

  it('splits long payloads into chunks of 40000 characters', () => {
    const { channel } = createHarness();

    const payload = 'a'.repeat(SLACK_MESSAGE_MAX_LENGTH * 2 + 100);
    const chunks = channel.splitIntoChunks(payload);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(40000);
    expect(chunks[1]).toHaveLength(40000);
    expect(chunks[2]).toHaveLength(100);
    expect(chunks.join('')).toBe(payload);
    expect(chunks.every((chunk) => chunk.length <= 40000)).toBe(true);

    // Short payloads stay intact.
    expect(channel.splitIntoChunks('hello')).toEqual(['hello']);
    expect(channel.splitIntoChunks('a'.repeat(40000))).toEqual(['a'.repeat(40000)]);

    // Custom maxSize override.
    expect(channel.splitIntoChunks('abcdef', 2)).toEqual(['ab', 'cd', 'ef']);

    // Empty text produces no chunks.
    expect(channel.splitIntoChunks('')).toEqual([]);
  });

  it('sends long responses as sequential chunks through the transport', async () => {
    const { channel, sendMessage } = createHarness();
    const longText = 'z'.repeat(50_000);

    await channel.sendResponse('C123456', {
      responseId: 'resp-1',
      text: longText,
      requiresConfirmation: false,
    });

    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage.mock.calls[0]?.[0]).toBe('C123456');
    expect(sendMessage.mock.calls[0]?.[1]).toHaveLength(40000);
    expect(sendMessage.mock.calls[0]?.[1]).toBe(longText.slice(0, 40000));
    expect(sendMessage.mock.calls[1]?.[1]).toHaveLength(10_000);
    expect(sendMessage.mock.calls[1]?.[1]).toBe(longText.slice(40000));
  });

  it('sends nothing when the response has no text', async () => {
    const { channel, sendMessage } = createHarness();
    await channel.sendResponse('C123456', { responseId: 'resp-2', text: '', requiresConfirmation: false });
    await channel.sendResponse('C123456', { responseId: 'resp-3', text: '   ', requiresConfirmation: false });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('requires a channelId for sendResponse (fail-closed)', async () => {
    const { channel } = createHarness();
    await expect(
      channel.sendResponse('', { responseId: 'resp-4', text: 'hi', requiresConfirmation: false }),
    ).rejects.toThrow('channelId');
  });

  it('converts runtime events into channel-scoped progress events without throwing', () => {
    const { channel, emit } = createHarness();

    channel.emitRuntimeEvent('agent.execution.started', { step: 'plan' });

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith(
      'agent.execution.started',
      expect.objectContaining({ step: 'plan', channel: 'slack', surface: 'slack' }),
    );

    // A missing event bus (structural mock) must never break the channel flow.
    const quiet = new SlackChannel(
      { botToken: 'xoxb-test-token' },
      { ...makeDeps(), runtimeEventBus: null } as unknown as SlackChannelDeps,
    );
    expect(() => quiet.emitRuntimeEvent('agent.execution.started', {})).not.toThrow();
  });

  it('validates inbound webhook requests against the configured signing secret (fail-closed)', () => {
    const secured = new SlackChannel(
      { botToken: 'xoxb-test-token', signingSecret: SIGNING_SECRET },
      makeDeps(),
    );

    const timestamp = nowSeconds() - 30;
    const goodHeaders = buildSlackHeaders(signSlackBody(SIGNING_SECRET, timestamp, BODY), timestamp);
    const badHeaders = buildSlackHeaders(signSlackBody('wrong-secret', timestamp, BODY), timestamp);

    expect(secured.validateWebhookRequest(goodHeaders, BODY)).toBe(true);
    expect(secured.validateWebhookRequest(badHeaders, BODY)).toBe(false);
    expect(secured.validateWebhookRequest(goodHeaders, '')).toBe(false);

    // No signing secret configured: every request is rejected (fail-closed).
    const unsecured = new SlackChannel(
      { botToken: 'xoxb-test-token' },
      makeDeps(),
    );
    expect(unsecured.validateWebhookRequest(goodHeaders, BODY)).toBe(false);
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

/** Builds a fresh fully-mocked deps record for extra channel instances. */
function makeDeps(): SlackChannelDeps {
  const parseSurfaceInteraction = vi.fn().mockReturnValue(null);
  const receiveCanonicalEvent = vi.fn().mockResolvedValue({ handled: true, status: 'success' });
  const sendReply = vi
    .fn()
    .mockResolvedValue({ ok: true, channelId: 'slack', status: 'delivered', timestamp: new Date().toISOString() });
  const admit = vi.fn().mockResolvedValue(null);
  const emit = vi.fn();
  const sendMessage = vi.fn().mockResolvedValue({ messageId: '1', threadTs: null });
  const updateMessage = vi.fn().mockResolvedValue(undefined);
  const uploadFile = vi.fn().mockResolvedValue({ fileId: 'F1' });
  return {
    surfaceOps: { parseSurfaceInteraction } as unknown as SlackChannelDeps['surfaceOps'],
    centralRuntime: { receiveCanonicalEvent, sendReply } as unknown as SlackChannelDeps['centralRuntime'],
    barrier: { admit } as unknown as SlackChannelDeps['barrier'],
    runtimeEventBus: { emit } as unknown as SlackChannelDeps['runtimeEventBus'],
    transport: { sendMessage, updateMessage, uploadFile },
  } as unknown as SlackChannelDeps;
}
