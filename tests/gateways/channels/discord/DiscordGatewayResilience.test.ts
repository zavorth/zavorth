import { describe, it, expect, jest } from '@jest/globals';
import {
  DiscordMalformedIdError,
  validateDiscordSnowflakeId,
  isValidDiscordSnowflake,
} from '../../../../src/gateways/channels/discord/DiscordGatewayMessageHelpers.js';
import { DiscordGatewayReplyService } from '../../../../src/gateways/channels/discord/discord-gateway/DiscordGatewayReplyService.js';
import { DiscordGateway } from '../../../../src/gateways/channels/discord/DiscordGateway.js';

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

  describe('DiscordGatewayReplyService archived thread auto-reopen', () => {
    it('automatically unarchives thread before dispatching message reply', async () => {
      const setArchivedMock = jest.fn(async () => undefined);
      const replyMock = jest.fn(async () => ({ id: 'reply-1' }));

      const message = {
        id: '123456789012345678',
        channel: {
          id: '123456789012345679',
          isThread: () => true,
          archived: true,
          setArchived: setArchivedMock,
        },
        reply: replyMock,
      };

      const mockPersistence = {
        markOutbound: jest.fn(),
      };

      const service = new DiscordGatewayReplyService({ persistence: mockPersistence as never });
      await service.replyToMessage(message as never, 'Hello from Zavorth!');

      expect(setArchivedMock).toHaveBeenCalledWith(false, expect.stringContaining('Auto-reopening'));
      expect(replyMock).toHaveBeenCalledWith(expect.objectContaining({ content: 'Hello from Zavorth!' }));
      expect(mockPersistence.markOutbound).toHaveBeenCalled();
    });

    it('throws DiscordMalformedIdError when editChannelMessage receives a malformed messageId', async () => {
      const service = new DiscordGatewayReplyService({ persistence: { markOutbound: jest.fn() } as never });
      await expect(service.editChannelMessage({} as never, 'malformed-msg-id', 'test')).rejects.toThrow(DiscordMalformedIdError);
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
