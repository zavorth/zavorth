import {
  SurfaceAffordancePortRegistry,
} from '../../../../../../src/domain/surface/application/surface-affordance/index.js';
import {
  TelegramSurfaceReactionAdapter,
} from '../../../../../../src/shared/infrastructure/channels/telegram/TelegramSurfaceReactionAdapter.js';
import {
  DiscordSurfaceReactionAdapter,
} from '../../../../../../src/shared/infrastructure/channels/discord/DiscordSurfaceReactionAdapter.js';
import {
  matchLifecycleReactionMapping,
  resolveLifecycleEmojiForStatus,
  parseReactionInteraction,
} from '../../../../../../src/domain/surface/application/surface-projection/interaction/SurfaceReactions.js';
import { replyWithTelegramSurfaceResponse } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/TelegramSurfaceResponseSender.js';
import { replyWithDiscordSurfaceResponse } from '../../../../../../src/domain/channels/infrastructure/plugins/discord/DiscordSurfaceResponseSender.js';
import type { SurfaceResponse } from '../../../../../../src/domain/surface/application/approval-card/index.js';

describe('SurfaceReactionAffordanceLoop (Phase 1)', () => {
  beforeEach(() => {
    SurfaceAffordancePortRegistry.getInstance().clear();
    jest.restoreAllMocks();
  });

  describe('SurfaceAffordancePortRegistry', () => {
    it('registers and resolves reaction ports', () => {
      const registry = SurfaceAffordancePortRegistry.getInstance();
      const telegramAdapter = new TelegramSurfaceReactionAdapter(async () => {});
      registry.registerReactionPort(telegramAdapter);

      expect(registry.getReactionPort('telegram')).toBe(telegramAdapter);
      expect(registry.getReactionPort('TELEGRAM')).toBe(telegramAdapter);
      expect(registry.getReactionPort('discord')).toBeNull();
    });

    it('returns degraded result when no port is registered', async () => {
      const registry = SurfaceAffordancePortRegistry.getInstance();
      const result = await registry.applyReaction({
        channel: 'slack',
        chatId: 'c123',
        messageId: 'm456',
        emoji: '✅',
      });

      expect(result.success).toBe(false);
      expect(result.degraded).toBe(true);
      expect(result.reason).toContain("No reaction port registered for channel 'slack'");
    });

    it('gracefully handles port execution failure without throwing', async () => {
      const registry = SurfaceAffordancePortRegistry.getInstance();
      const faultyAdapter = new TelegramSurfaceReactionAdapter(async () => {
        throw new Error('Telegram network timed out');
      });
      registry.registerReactionPort(faultyAdapter);

      const result = await registry.applyReaction({
        channel: 'telegram',
        chatId: '12345',
        messageId: 67890,
        emoji: '⏳',
      });

      expect(result.success).toBe(false);
      expect(result.degraded).toBe(true);
      expect(result.reason).toContain('Telegram network timed out');
    });
  });

  describe('TelegramSurfaceReactionAdapter', () => {
    it('validates Telegram messageId is numeric', async () => {
      const adapter = new TelegramSurfaceReactionAdapter(async () => {});
      const result = await adapter.applyReaction({
        channel: 'telegram',
        chatId: '100',
        messageId: 'not-a-number',
        emoji: '✅',
      });

      expect(result.success).toBe(false);
      expect(result.degraded).toBe(true);
      expect(result.reason).toContain('Invalid non-numeric Telegram messageId');
    });

    it('invokes executor with parsed numeric messageId', async () => {
      const executor = jest.fn().mockResolvedValue(undefined);
      const adapter = new TelegramSurfaceReactionAdapter(executor);

      const result = await adapter.applyReaction({
        channel: 'telegram',
        chatId: '9876',
        messageId: '1234',
        emoji: '✅',
      });

      expect(result.success).toBe(true);
      expect(result.degraded).toBe(false);
      expect(executor).toHaveBeenCalledWith('9876', 1234, '✅');
    });
  });

  describe('DiscordSurfaceReactionAdapter', () => {
    it('validates Discord messageId is non-empty', async () => {
      const adapter = new DiscordSurfaceReactionAdapter(async () => {});
      const result = await adapter.applyReaction({
        channel: 'discord',
        chatId: '100',
        messageId: '  ',
        emoji: '✅',
      });

      expect(result.success).toBe(false);
      expect(result.degraded).toBe(true);
      expect(result.reason).toContain('Empty Discord messageId');
    });

    it('invokes executor with string messageId and emoji', async () => {
      const executor = jest.fn().mockResolvedValue(undefined);
      const adapter = new DiscordSurfaceReactionAdapter(executor);

      const result = await adapter.applyReaction({
        channel: 'discord',
        chatId: 'channel-1',
        messageId: 'msg-999',
        emoji: '⚠️',
      });

      expect(result.success).toBe(true);
      expect(result.degraded).toBe(false);
      expect(executor).toHaveBeenCalledWith('channel-1', 'msg-999', '⚠️');
    });
  });

  describe('Lifecycle Reaction Mapping & Parsing', () => {
    it('maps lifecycle statuses to emojis deterministically', () => {
      expect(resolveLifecycleEmojiForStatus('queued')).toBe('⏳');
      expect(resolveLifecycleEmojiForStatus('running')).toBe('⏳');
      expect(resolveLifecycleEmojiForStatus('completed')).toBe('✅');
      expect(resolveLifecycleEmojiForStatus('cancelled')).toBe('⏹');
      expect(resolveLifecycleEmojiForStatus('timeout-heartbeat')).toBe('⚠️');
      expect(resolveLifecycleEmojiForStatus('failed')).toBe('❌');
    });

    it('matches lifecycle emojis and aliases', () => {
      const match1 = matchLifecycleReactionMapping('⏳');
      expect(match1?.action).toBe('in_progress');

      const match2 = matchLifecycleReactionMapping(':white_check_mark:');
      expect(match2?.action).toBe('done');

      const match3 = matchLifecycleReactionMapping('🛑');
      expect(match3?.action).toBe('cancelled');
    });

    it('parses reaction into semantic interaction event with lifecycle action', () => {
      const event = parseReactionInteraction({
        surface: 'telegram',
        reaction: '⏳',
        messageId: 'msg-1',
        chatId: 'chat-1',
      });

      expect(event.action).toBe('in_progress');
      expect(event.controlId).toBe('async-task-lifecycle');
      expect(event.metadata?.lifecycleAction).toBe('in_progress');
    });

    it('preserves approval reaction parsing for permission cards', () => {
      const event = parseReactionInteraction({
        surface: 'telegram',
        reaction: '✅',
        approvalId: 'appr-123',
        messageId: 'msg-1',
      });

      expect(event.action).toBe('approve');
      expect(event.choice).toBe('once');
      expect(event.approvalId).toBe('appr-123');
    });
  });

  describe('replyWithTelegramSurfaceResponse with Affordance Loop', () => {
    const sampleResponse: SurfaceResponse = {
      version: '2026-05-12.surface-response-v1',
      id: 'resp-test-tg',
      title: 'Approval Needed',
      intent: 'permission_prompt',
      source: 'test',
      status: 'pending',
      summary: 'Approval Needed',
      blocks: [],
      actions: [
        { id: 'approve', label: 'Approve', style: 'primary' },
        { id: 'deny', label: 'Deny', style: 'danger' },
      ],
    };

    it('returns suggestedReactions and voiceReplyEnabled in Telegram result', async () => {
      const mockReply = jest.fn().mockResolvedValue({ message_id: 101 });
      const ctx = {
        chat: { id: 555 },
        reply: mockReply,
      };

      const res = await replyWithTelegramSurfaceResponse(ctx as never, sampleResponse);

      expect(res.messageId).toBe(101);
      expect(res.chatId).toBe('555');
      expect(Array.isArray(res.suggestedReactions)).toBe(true);
      expect(res.suggestedReactions?.length).toBeGreaterThan(0);
      expect(res.voiceReplyEnabled).toBe(true);
    });

    it('applies reactions via port registry when applyReactions option is supplied', async () => {
      const executed: Array<{ chatId: string | number; messageId: number; reaction: string }> = [];
      const adapter = new TelegramSurfaceReactionAdapter(async (chatId, messageId, reaction) => {
        executed.push({ chatId, messageId, reaction });
      });
      SurfaceAffordancePortRegistry.getInstance().registerReactionPort(adapter);

      const mockReply = jest.fn().mockResolvedValue({ message_id: 202 });
      const ctx = {
        chat: { id: 777 },
        reply: mockReply,
      };

      const res = await replyWithTelegramSurfaceResponse(ctx as never, sampleResponse, {
        applyReactions: ['✅'],
      });

      expect(res.reactionApplied).toBe(true);
      expect(res.reactionDegraded).toBe(false);
      expect(executed).toEqual([{ chatId: '777', messageId: 202, reaction: '✅' }]);
    });

    it('handles reaction failure gracefully without interrupting telegram reply', async () => {
      const adapter = new TelegramSurfaceReactionAdapter(async () => {
        throw new Error('Telegram Bot API blocked reaction');
      });
      SurfaceAffordancePortRegistry.getInstance().registerReactionPort(adapter);

      const mockReply = jest.fn().mockResolvedValue({ message_id: 303 });
      const ctx = {
        chat: { id: 888 },
        reply: mockReply,
      };

      const res = await replyWithTelegramSurfaceResponse(ctx as never, sampleResponse, {
        applyReactions: ['✅'],
      });

      expect(res.messageId).toBe(303);
      expect(res.reactionApplied).toBe(false);
      expect(res.reactionDegraded).toBe(true);
      expect(res.degradationReason).toContain('Telegram Bot API blocked reaction');
    });
  });

  describe('replyWithDiscordSurfaceResponse with Affordance Loop', () => {
    const sampleResponse: SurfaceResponse = {
      version: '2026-05-12.surface-response-v1',
      id: 'resp-test-dc',
      title: 'Discord Prompt',
      intent: 'permission_prompt',
      source: 'test',
      status: 'pending',
      summary: 'Discord Prompt',
      blocks: [],
      actions: [
        { id: 'approve', label: 'Approve', style: 'primary' },
      ],
    };

    it('returns suggestedReactions and voiceReplyEnabled in Discord result', async () => {
      const mockReply = jest.fn().mockResolvedValue({ messageId: 'discord-msg-1' });
      const ctx = {
        chatId: 'discord-chan-1',
        reply: mockReply,
      };

      const res = await replyWithDiscordSurfaceResponse(ctx, sampleResponse);

      expect(res.messageId).toBe('discord-msg-1');
      expect(res.chatId).toBe('discord-chan-1');
      expect(Array.isArray(res.suggestedReactions)).toBe(true);
      expect(res.voiceReplyEnabled).toBe(false); // voice_reply is false in builtin discord profile
    });

    it('applies reactions via port registry when autoReact is true', async () => {
      const executed: Array<{ chatId: string; messageId: string; reaction: string }> = [];
      const adapter = new DiscordSurfaceReactionAdapter(async (chatId, messageId, reaction) => {
        executed.push({ chatId, messageId, reaction });
      });
      SurfaceAffordancePortRegistry.getInstance().registerReactionPort(adapter);

      const mockReply = jest.fn().mockResolvedValue({ messageId: 'discord-msg-2' });
      const ctx = {
        chatId: 'discord-chan-2',
        reply: mockReply,
      };

      const res = await replyWithDiscordSurfaceResponse(ctx, sampleResponse, {
        autoReact: true,
      });

      expect(res.reactionApplied).toBe(true);
      expect(res.reactionDegraded).toBe(false);
      expect(executed.length).toBe(1);
      expect(executed[0].chatId).toBe('discord-chan-2');
      expect(executed[0].messageId).toBe('discord-msg-2');
    });
  });
});
