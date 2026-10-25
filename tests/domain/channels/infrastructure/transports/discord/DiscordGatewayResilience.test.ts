import { describe, it, expect, jest } from '@jest/globals';
import {
  DiscordMalformedIdError,
  validateDiscordSnowflakeId,
  isValidDiscordSnowflake,
} from '../../../../../../src/domain/channels/infrastructure/transports/discord/DiscordGatewayMessageHelpers.js';
import {
  DiscordChannel,
  type DiscordChannelDeps,
} from '../../../../../../src/domain/channels/infrastructure/transports/discord/DiscordChannel.js';
import { DiscordGateway } from '../../../../../../src/domain/channels/infrastructure/transports/discord/DiscordGateway.js';
import type { ActionAdmission } from '../../../../../../src/domain/agent-control/AgentActionBarrier.js';

/**
 * Discord resilience & validation (Phase C4.4 retarget).
 *
 * Snowflake validation and the live DiscordGateway scenarios are unchanged.
 * The dead DiscordGatewayReplyService scenarios were replaced with canonical
 * resilience guarantees of the DiscordChannel transport: barrier admissions
 * are always released (even when parsing throws), transport failures surface
 * to the caller (pacing/retries are core-owned), and the lifecycle restarts
 * cleanly after a stop.
 */

describe('Discord Gateway Resilience & Validation (F17.4)', () => {
  describe('Snowflake ID validation', () => {
    it('validates 17-20 digit snowflakes correctly', () => {
      expect(isValidDiscordSnowflake('12345678901234567')).toBe(true);
      expect(isValidDiscordSnowflake('12345678901234567890')).toBe(true);
      expect(isValidDiscordSnowflake('12345')).toBe(false);
      expect(isValidDiscordSnowflake('abc123456789012345')).toBe(false);
      expect(isValidDiscordSnowflake('')).toBe(false);
    });

    it('throws typed DiscordMalformedIdError for malformed IDs', () => {
      expect(() => validateDiscordSnowflakeId('invalid-id', 'channel')).toThrow(DiscordMalformedIdError);

      try {
        validateDiscordSnowflakeId('99999', 'user');
        expect.unreachable();
      } catch (err: unknown) {
        expect(err).toBeInstanceOf(DiscordMalformedIdError);
        const discordErr = err as DiscordMalformedIdError;
        expect(discordErr.code).toBe('MALFORMED_DISCORD_ID');
        expect(discordErr.targetType).toBe('user');
        expect(discordErr.providedId).toBe('99999');
        expect(discordErr.actionableGuidance).toContain('Please provide a valid 17-20 digit Snowflake ID');
      }
    });
  });

  describe('DiscordChannel canonical resilience', () => {
    function createChannelHarness(options: {
      parseImpl?: () => unknown;
      sendMessageImpl?: () => Promise<unknown>;
    } = {}) {
      const admission: ActionAdmission = {
        signal: new AbortController().signal,
        toolName: 'discord_ingress',
        surface: 'discord',
        release: jest.fn(),
      };
      const parseSurfaceInteraction = jest.fn(
        options.parseImpl ?? (() => null),
      );
      const receiveCanonicalEvent = jest.fn(async () => ({ handled: true, status: 'success' }));
      const sendMessage = jest.fn(
        options.sendMessageImpl ?? (async () => ({ messageId: 'reply-1' })),
      );
      const deps = {
        surfaceOps: { parseSurfaceInteraction },
        centralRuntime: { receiveCanonicalEvent, sendReply: jest.fn() },
        barrier: { admit: jest.fn(async () => admission) },
        runtimeEventBus: { emit: jest.fn() },
        transport: { sendMessage, updateMessage: jest.fn(), uploadFile: jest.fn() },
      } as unknown as DiscordChannelDeps;
      const channel = new DiscordChannel({ botToken: 'discord-bot-token' }, deps);
      return { channel, admission, parseSurfaceInteraction, sendMessage };
    }

    const INBOUND_MESSAGE = {
      id: '999888777666555444',
      channel_id: '111222333444555666',
      author: { id: '123456789012345678' },
      content: 'resilience probe',
    };

    it('releases the barrier admission when surface parsing throws (no leaked admissions)', async () => {
      const harness = createChannelHarness({
        parseImpl: () => {
          throw new Error('surface parser exploded');
        },
      });

      await expect(harness.channel.ingest(INBOUND_MESSAGE)).rejects.toThrow('surface parser exploded');
      expect(harness.admission.release).toHaveBeenCalledTimes(1);
    });

    it('releases the barrier admission when no semantic event resolves', async () => {
      const harness = createChannelHarness({ parseImpl: () => null });

      await expect(harness.channel.ingest(INBOUND_MESSAGE)).resolves.toBeNull();
      expect(harness.admission.release).toHaveBeenCalledTimes(1);
    });

    it('surfaces transport failures to the caller instead of swallowing them', async () => {
      const harness = createChannelHarness({
        sendMessageImpl: async () => {
          throw new Error('discord api unreachable');
        },
      });

      await expect(
        harness.channel.sendResponse('111222333444555666', {
          responseId: 'resp-1',
          text: 'hello',
          requiresConfirmation: false,
        }),
      ).rejects.toThrow('discord api unreachable');
      // No self-healing retries: pacing/retries are core-owned.
      expect(harness.sendMessage).toHaveBeenCalledTimes(1);
    });

    it('stops the chunk flow at the first transport failure (no silent partial delivery)', async () => {
      let calls = 0;
      const harness = createChannelHarness({
        sendMessageImpl: async () => {
          calls += 1;
          if (calls === 1) {
            throw new Error('first chunk failed');
          }
          return { messageId: 'reply-1' };
        },
      });

      await expect(
        harness.channel.sendResponse('111222333444555666', {
          responseId: 'resp-2',
          text: 'a'.repeat(4_100),
          requiresConfirmation: false,
        }),
      ).rejects.toThrow('first chunk failed');
      expect(harness.sendMessage).toHaveBeenCalledTimes(1);
    });

    it('never touches the transport for empty or whitespace responses', async () => {
      const harness = createChannelHarness();

      await harness.channel.sendResponse('111222333444555666', {
        responseId: 'resp-3',
        text: '   ',
        requiresConfirmation: false,
      });
      expect(harness.sendMessage).not.toHaveBeenCalled();
    });

    it('restarts cleanly after a stop (lifecycle reconnection)', async () => {
      const harness = createChannelHarness();

      await harness.channel.start();
      expect(harness.channel.isStarted()).toBe(true);
      await harness.channel.stop();
      expect(harness.channel.isStarted()).toBe(false);

      // Reconnection: the canonical lifecycle gate reopens without residue.
      await harness.channel.start();
      expect(harness.channel.isStarted()).toBe(true);
      await expect(
        harness.channel.ingest(INBOUND_MESSAGE),
      ).resolves.toBeNull();
    });
  });

  describe('DiscordGateway inbound & broadcast validation', () => {
    it('throws DiscordMalformedIdError when threadId is malformed', async () => {
      const gateway = new DiscordGateway({ processMessage: jest.fn() } as never);
      await expect(
        gateway.simulateIncomingMessage({
          userId: '123456789012345678',
          channelId: '123456789012345679',
          threadId: 'invalid-thread-id',
          rawText: 'Hello',
        }),
      ).rejects.toThrow(DiscordMalformedIdError);
    });

    it('throws DiscordMalformedIdError when broadcast recipient guild ID is malformed', async () => {
      const gateway = new DiscordGateway(undefined, {
        allowedGuildIds: ['invalid-guild-99'],
      });
      await gateway.start();
      await expect(gateway.broadcast('Global announcement')).rejects.toThrow(DiscordMalformedIdError);
    });
  });
});
