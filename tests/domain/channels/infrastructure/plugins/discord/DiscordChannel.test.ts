import { describe, it, expect, jest } from '@jest/globals';
const vi = jest;
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ActionAdmission } from '../../../../../../src/domain/agent-control/AgentActionBarrier.js';
import type { ChannelSemanticInteractionEvent } from '../../../../../../src/domain/channels/application/surface-ports/ChannelSurfaceOpsPort.js';
import {
  DiscordChannel,
  DISCORD_MESSAGE_MAX_LENGTH,
  DISCORD_MIN_EDIT_INTERVAL_MS,
  DISCORD_MAX_PAYLOAD_BYTES,
  type DiscordChannelConfig,
  type DiscordChannelDeps,
} from '../../../../../../src/domain/channels/infrastructure/plugins/discord/DiscordChannel.js';
import {
  DiscordBridgeGateway,
  signDiscordBridgeEnvelope,
  type DiscordBridgeInboundEnvelope,
} from '../../../../../../src/domain/channels/infrastructure/plugins/discord/DiscordBridgeGateway.js';

/**
 * DiscordChannel — Phase C4.3 canonical construction suite.
 *
 * All external boundaries are mocked: the Discord HTTP transport through the
 * injected DiscordTransportApi, and the core-owned dependencies (surfaceOps,
 * centralRuntime, barrier, runtimeEventBus) through vi.fn() doubles. The
 * bridge security block exercises the real DiscordBridgeGateway against a
 * throwaway directory tree, proving the timing-safe signature cure.
 */

const BRIDGE_SECRET = 'zavorth-discord-bridge-secret';

function createAdmission(): ActionAdmission {
  const controller = new AbortController();
  return {
    signal: controller.signal,
    toolName: 'discord_ingress',
    surface: 'discord',
    release: vi.fn(),
  };
}

function createMessagePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: '999888777666555444',
    channel_id: '111222333444555666',
    guild_id: '777666555444333222',
    author: { id: '123456789012345678' },
    content: 'continue a tarefa',
    ...overrides,
  };
}

function createButtonInteractionPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: '555444333222111000',
    channel_id: '111222333444555666',
    guild_id: '777666555444333222',
    user: { id: '123456789012345678' },
    data: { custom_id: 'approve:perm-1', values: null },
    message: { id: '999888777666555444', content: '' },
    ...overrides,
  };
}

function createSemanticEvent(
  overrides: Partial<ChannelSemanticInteractionEvent> = {},
): ChannelSemanticInteractionEvent {
  return {
    version: 'semantic-interaction/v1',
    surface: 'discord',
    kind: 'command',
    controlId: null,
    optionId: null,
    approvalId: null,
    choice: null,
    action: 'unknown',
    raw: 'continue a tarefa',
    actorId: '123456789012345678',
    sessionId: 'discord:111222333444555666',
    ...overrides,
  };
}

interface HarnessOptions {
  config?: Partial<DiscordChannelConfig>;
  admitResult?: ActionAdmission | null;
  parseResult?: ChannelSemanticInteractionEvent | null;
}

interface Harness {
  channel: DiscordChannel;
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
    .mockResolvedValue({ ok: true, channelId: 'discord', status: 'delivered', timestamp: new Date().toISOString() });
  const admit = vi.fn().mockResolvedValue(options.admitResult ?? null);
  const emit = vi.fn();
  const sendMessage = vi.fn().mockResolvedValue({ messageId: '999888777666555999', threadId: null });
  const updateMessage = vi.fn().mockResolvedValue(undefined);
  const uploadFile = vi.fn().mockResolvedValue({ fileId: 'F0001' });
  const deps = {
    surfaceOps: { parseSurfaceInteraction },
    centralRuntime: { receiveCanonicalEvent, sendReply },
    barrier: { admit },
    runtimeEventBus: { emit },
    transport: { sendMessage, updateMessage, uploadFile },
  } as unknown as DiscordChannelDeps;
  const channel = new DiscordChannel(
    { botToken: 'discord-bot-token', ...options.config },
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

describe('DiscordChannel', () => {
  it('declares the canonical capability manifest', () => {
    const { channel } = createHarness();
    expect(channel.capabilities.pacing.streamMode).toBe('draft');
    expect(channel.capabilities.pacing.minEditIntervalMs).toBe(1250);
    expect(channel.capabilities.pacing.minEditIntervalMs).toBe(DISCORD_MIN_EDIT_INTERVAL_MS);
    expect(channel.capabilities.text.maxMessageLength).toBe(2000);
    expect(channel.capabilities.text.maxMessageLength).toBe(DISCORD_MESSAGE_MAX_LENGTH);
    expect(channel.capabilities.text.supportsMarkdown).toBe(true);
    expect(channel.capabilities.media.supportedTypes).toEqual(['image', 'audio', 'video', 'document']);
    expect(channel.capabilities.media.maxPayloadBytes).toBe(25 * 1024 * 1024);
    expect(channel.capabilities.media.maxPayloadBytes).toBe(DISCORD_MAX_PAYLOAD_BYTES);
    expect(channel.capabilities.interaction).toEqual({
      supportsButtons: true,
      supportsReactions: true,
      supportsThreads: true,
    });
    expect(channel.capabilities.rich).toEqual({ supportsEmbeds: true, supportsComponents: true });
  });

  it('requires a bot token (fail-closed constructor)', () => {
    const deps = makeDeps();
    expect(() => new DiscordChannel({ botToken: '' }, deps)).toThrow();
    expect(() => new DiscordChannel({ botToken: '   ' }, deps)).toThrow();
    expect(() => new DiscordChannel({ botToken: 'valid-token' }, deps)).not.toThrow();
  });

  it('resolves the sessionId in the discord:${channelId} format', () => {
    const { channel } = createHarness();
    expect(channel.resolveSessionId(createMessagePayload())).toBe('discord:111222333444555666');
    // Channel as an object shape.
    expect(
      channel.resolveSessionId({ channel: { id: '999000111222333444' }, author: { id: '123456789012345678' } }),
    ).toBe('discord:999000111222333444');
    // Interaction payload form.
    expect(channel.resolveSessionId(createButtonInteractionPayload())).toBe('discord:111222333444555666');
  });

  it('verifies the userId allowlist correctly', () => {
    const { channel } = createHarness();

    // No allowlist configured: open channel.
    expect(channel.isAuthorized(createMessagePayload())).toBe(true);
    expect(channel.isAuthorized({ channel_id: 'C1', author: { id: '999999999999999999' }, content: 'hi' })).toBe(true);

    // Configured allowlist: only listed user ids pass.
    const restricted = new DiscordChannel(
      { botToken: 'discord-bot-token', allowedUserIds: ['123456789012345678', '987654321098765432'] },
      makeDeps(),
    );
    expect(restricted.isAuthorized(createMessagePayload())).toBe(true);
    expect(restricted.isAuthorized({ channel_id: 'C1', author: { id: '999999999999999999' }, content: 'hi' })).toBe(false);
    expect(restricted.isAuthorized({ channel_id: 'C2', user: { id: '987654321098765432' }, data: { custom_id: 'x' } })).toBe(true);

    // Unresolvable user id while restricted: fail-closed.
    expect(restricted.isAuthorized({ channel_id: 'C1' })).toBe(false);
  });

  it('blocks ingress when barrier.admit returns null (fail-closed)', async () => {
    const { channel, parseSurfaceInteraction, admit } = createHarness({ admitResult: null });
    const result = await channel.ingest(createMessagePayload());
    expect(result).toBeNull();
    expect(admit).toHaveBeenCalledTimes(1);
    expect(admit).toHaveBeenCalledWith('discord:111222333444555666', {
      toolName: 'discord_ingress',
      surface: 'discord',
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

    const result = await channel.ingest(createMessagePayload());

    expect(result).toBe(event);
    expect(parseSurfaceInteraction).toHaveBeenCalledTimes(1);
    expect(parseSurfaceInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'discord',
        raw: 'continue a tarefa',
        kindHint: 'text',
        actorId: '123456789012345678',
        sessionId: 'discord:111222333444555666',
        metadata: expect.objectContaining({
          channelId: '111222333444555666',
          userId: '123456789012345678',
          messageId: '999888777666555444',
          platform: 'discord',
          guildId: '777666555444333222',
        }),
      }),
    );
    expect(admission.release).toHaveBeenCalled();
  });

  it('normalizes message-component interactions as callback interactions', async () => {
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

    const result = await channel.ingest(createButtonInteractionPayload());

    expect(result).toBe(event);
    expect(parseSurfaceInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'discord',
        raw: 'approve:perm-1',
        kindHint: 'callback',
        actorId: '123456789012345678',
        sessionId: 'discord:111222333444555666',
        metadata: expect.objectContaining({ interactionId: '555444333222111000', channelId: '111222333444555666' }),
      }),
    );
    expect(admission.release).toHaveBeenCalled();
  });

  it('normalizes select-menu interactions with the chosen values appended to the raw', async () => {
    const admission = createAdmission();
    const event = createSemanticEvent({ kind: 'callback', raw: 'pick-option:a b' });
    const { channel, parseSurfaceInteraction } = createHarness({
      admitResult: admission,
      parseResult: event,
    });

    const result = await channel.ingest(
      createButtonInteractionPayload({ data: { custom_id: 'pick-option', values: ['a', 'b'] } }),
    );

    expect(result).toBe(event);
    expect(parseSurfaceInteraction).toHaveBeenCalledWith(
      expect.objectContaining({
        raw: 'pick-option a b',
        kindHint: 'callback',
      }),
    );
    expect(admission.release).toHaveBeenCalled();
  });

  it('blocks ingress for unauthorized actors before touching the barrier', async () => {
    const event = createSemanticEvent();
    const { channel, admit } = createHarness({
      config: { allowedUserIds: ['123456789012345678'] },
      admitResult: createAdmission(),
      parseResult: event,
    });

    const result = await channel.ingest({ channel_id: 'C1', author: { id: '999999999999999999' }, content: 'hi' });

    expect(result).toBeNull();
    expect(admit).not.toHaveBeenCalled();
  });

  it('blocks ingress when the payload carries no channel and no interaction (fail-closed)', async () => {
    const { channel, admit, parseSurfaceInteraction } = createHarness({
      admitResult: createAdmission(),
      parseResult: createSemanticEvent(),
    });

    expect(await channel.ingest(null)).toBeNull();
    expect(await channel.ingest({})).toBeNull();
    expect(await channel.ingest({ channel_id: '111222333444555666' })).toBeNull(); // no interaction payload
    expect(await channel.ingest({ guild_id: '777666555444333222' })).toBeNull(); // no channel
    expect(admit).not.toHaveBeenCalled();
    expect(parseSurfaceInteraction).not.toHaveBeenCalled();
  });

  it('splits long payloads into chunks of 2000 characters', () => {
    const { channel } = createHarness();

    const payload = 'a'.repeat(DISCORD_MESSAGE_MAX_LENGTH * 2 + 100);
    const chunks = channel.splitIntoChunks(payload);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(2000);
    expect(chunks[1]).toHaveLength(2000);
    expect(chunks[2]).toHaveLength(100);
    expect(chunks.join('')).toBe(payload);
    expect(chunks.every((chunk) => chunk.length <= 2000)).toBe(true);

    // Short payloads stay intact.
    expect(channel.splitIntoChunks('hello')).toEqual(['hello']);
    expect(channel.splitIntoChunks('a'.repeat(2000))).toEqual(['a'.repeat(2000)]);

    // Custom maxSize override.
    expect(channel.splitIntoChunks('abcdef', 2)).toEqual(['ab', 'cd', 'ef']);

    // Empty text produces no chunks.
    expect(channel.splitIntoChunks('')).toEqual([]);
  });

  it('sends long responses as sequential chunks through the transport', async () => {
    const { channel, sendMessage } = createHarness();
    const longText = 'z'.repeat(4_100);

    await channel.sendResponse('111222333444555666', {
      responseId: 'resp-1',
      text: longText,
      requiresConfirmation: false,
    });

    expect(sendMessage).toHaveBeenCalledTimes(3);
    expect(sendMessage.mock.calls[0]?.[0]).toBe('111222333444555666');
    expect(sendMessage.mock.calls[0]?.[1]).toHaveLength(2000);
    expect(sendMessage.mock.calls[0]?.[1]).toBe(longText.slice(0, 2000));
    expect(sendMessage.mock.calls[1]?.[1]).toBe(longText.slice(2000, 4000));
    expect(sendMessage.mock.calls[2]?.[1]).toBe(longText.slice(4000));
  });

  it('sends nothing when the response has no text', async () => {
    const { channel, sendMessage } = createHarness();
    await channel.sendResponse('111222333444555666', { responseId: 'resp-2', text: '', requiresConfirmation: false });
    await channel.sendResponse('111222333444555666', { responseId: 'resp-3', text: '   ', requiresConfirmation: false });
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
      expect.objectContaining({ step: 'plan', channel: 'discord', surface: 'discord' }),
    );

    // A missing event bus (structural mock) must never break the channel flow.
    const quiet = new DiscordChannel(
      { botToken: 'discord-bot-token' },
      { ...makeDeps(), runtimeEventBus: null } as unknown as DiscordChannelDeps,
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

describe('DiscordBridgeGateway signature/token validation (timing-safe)', () => {
  /** Frozen clock: deterministic envelope ages, independent of config defaults. */
  const BRIDGE_NOW = Date.now();

  function createTempPaths() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-discord-channel-bridge-'));
    return {
      root,
      inboxDir: path.join(root, 'inbox'),
      processedDir: path.join(root, 'processed'),
      rejectedDir: path.join(root, 'rejected'),
      outboxDir: path.join(root, 'outbox'),
      stateFilePath: path.join(root, 'runtime', 'state.json'),
      statusFilePath: path.join(root, 'runtime', 'status.json'),
      secretFilePath: path.join(root, 'runtime', 'secret.key'),
    };
  }

  function createSignedEnvelope(
    secret: string,
    overrides: Partial<DiscordBridgeInboundEnvelope> = {},
  ): DiscordBridgeInboundEnvelope {
    const envelope: DiscordBridgeInboundEnvelope = {
      protocol: 'ZAVORTH_DISCORD_BRIDGE_V1' as const,
      eventId: 'discord-event-test',
      createdAt: new Date(BRIDGE_NOW - 5_000).toISOString(),
      author: { id: '123456789012345678', username: 'operator' },
      channel: { id: '111222333444555666', guildId: '777666555444333222', type: 'guild_text' },
      message: { id: '999888777666555444', content: 'continue a tarefa' },
      signature: '',
      ...overrides,
    };
    const { signature: _omit, ...unsigned } = envelope;
    envelope.signature = signDiscordBridgeEnvelope(secret, unsigned);
    return envelope;
  }

  function createBridgeGateway(temp: ReturnType<typeof createTempPaths>): DiscordBridgeGateway {
    const broker = {
      registerGateway: vi.fn(),
      broadcast: vi.fn(),
      processMessage: vi.fn(async () => undefined),
    };
    return new DiscordBridgeGateway({
      broker: broker as never,
      enabled: true,
      secret: BRIDGE_SECRET,
      allowedGuildIds: ['777666555444333222'],
      maxAgeMs: 60_000,
      now: () => new Date(BRIDGE_NOW),
      inboxDir: temp.inboxDir,
      processedDir: temp.processedDir,
      rejectedDir: temp.rejectedDir,
      outboxDir: temp.outboxDir,
      stateFilePath: temp.stateFilePath,
      statusFilePath: temp.statusFilePath,
      secretFilePath: temp.secretFilePath,
    });
  }

  it('accepts a relay envelope carrying a valid HMAC signature', async () => {
    const temp = createTempPaths();
    const gateway = createBridgeGateway(temp);
    const envelope = createSignedEnvelope(BRIDGE_SECRET);

    const result = await gateway.ingestEnvelope(envelope);

    expect(result).toEqual({ accepted: true, chatId: 'discord:guild:777666555444333222:channel:111222333444555666' });
  });

  it('rejects a forged signature (HMAC computed with the wrong secret)', async () => {
    const temp = createTempPaths();
    const gateway = createBridgeGateway(temp);
    const forged = createSignedEnvelope('wrong-secret');

    const result = await gateway.ingestEnvelope(forged);

    expect(result).toEqual({ accepted: false, reason: 'Discord bridge signature is invalid.' });
  });

  it('rejects an expired envelope even with a valid signature (replay protection)', async () => {
    const temp = createTempPaths();
    const gateway = createBridgeGateway(temp);
    const expired = createSignedEnvelope(BRIDGE_SECRET, {
      createdAt: new Date(BRIDGE_NOW - 5 * 60 * 1000).toISOString(),
    });

    const result = await gateway.ingestEnvelope(expired);

    expect(result).toEqual({ accepted: false, reason: 'Discord bridge envelope expired or came from the future.' });
  });

  it('compares signatures of arbitrary lengths in constant time without throwing', async () => {
    const temp = createTempPaths();
    const gateway = createBridgeGateway(temp);
    const valid = createSignedEnvelope(BRIDGE_SECRET);

    // Radically shorter and longer forgeries must be rejected by VALUE
    // comparison, never by a length early-return that leaks timing.
    const shortForgery = { ...valid, signature: 'a' };
    const longForgery = { ...valid, signature: `${valid.signature}${'a'.repeat(512)}` };
    const emptyForgery = { ...valid, signature: '' };

    for (const forgery of [shortForgery, longForgery, emptyForgery]) {
      const result = await gateway.ingestEnvelope(forgery);
      expect(result).toEqual({ accepted: false, reason: 'Discord bridge signature is invalid.' });
    }

    // Sanity: the untouched original still passes (the cure changed no
    // accept/reject semantics — only the timing channel).
    const again = await gateway.ingestEnvelope(valid);
    expect(again).toEqual({ accepted: true, chatId: 'discord:guild:777666555444333222:channel:111222333444555666' });
  });
});

/** Builds a fresh fully-mocked deps record for extra channel instances. */
function makeDeps(): DiscordChannelDeps {
  const parseSurfaceInteraction = vi.fn().mockReturnValue(null);
  const receiveCanonicalEvent = vi.fn().mockResolvedValue({ handled: true, status: 'success' });
  const sendReply = vi
    .fn()
    .mockResolvedValue({ ok: true, channelId: 'discord', status: 'delivered', timestamp: new Date().toISOString() });
  const admit = vi.fn().mockResolvedValue(null);
  const emit = vi.fn();
  const sendMessage = vi.fn().mockResolvedValue({ messageId: '1', threadId: null });
  const updateMessage = vi.fn().mockResolvedValue(undefined);
  const uploadFile = vi.fn().mockResolvedValue({ fileId: 'F1' });
  return {
    surfaceOps: { parseSurfaceInteraction } as unknown as DiscordChannelDeps['surfaceOps'],
    centralRuntime: { receiveCanonicalEvent, sendReply } as unknown as DiscordChannelDeps['centralRuntime'],
    barrier: { admit } as unknown as DiscordChannelDeps['barrier'],
    runtimeEventBus: { emit } as unknown as DiscordChannelDeps['runtimeEventBus'],
    transport: { sendMessage, updateMessage, uploadFile },
  } as unknown as DiscordChannelDeps;
}
