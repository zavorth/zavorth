import {
  InboundReactionResolutionService,
  type InboundReactionEvent,
} from '../../../../src/domain/surface/application/surface-projection/interaction/InboundReactionResolutionService.js';
import {
  MessageActionRegistry,
} from '../../../../src/domain/surface/application/surface-response/MessageActionRegistry.js';
import {
  registerPermissionReactionActions,
} from '../../../../src/domain/surface/application/surface-projection/interaction/SurfaceReactions.js';

describe('InboundReactionResolutionService (Aditivo 4)', () => {
  let service: InboundReactionResolutionService;
  let registry: MessageActionRegistry;

  beforeEach(() => {
    MessageActionRegistry.resetForTests();
    InboundReactionResolutionService.resetForTests();
    registry = MessageActionRegistry.getInstance();
    service = new InboundReactionResolutionService(registry);

    // Register standard approval actions on message msg-approval-1
    registerPermissionReactionActions('msg-approval-1');
  });

  afterEach(() => {
    MessageActionRegistry.resetForTests();
    InboundReactionResolutionService.resetForTests();
  });

  describe('Data-Driven Exact Emoji Resolution', () => {
    it('resolves canonical emoji ✅ into approved SemanticInteractionEvent with audit receipt', () => {
      const event: InboundReactionEvent = {
        channelId: 'telegram',
        chatId: 'chat-100',
        messageId: 'msg-approval-1',
        actorId: 'user-alice',
        emoji: '✅',
        event: 'reaction:added',
      };

      const result = service.resolveInboundReaction(event, {
        controlId: 'agent-permission-choices',
        allowedActorIds: ['user-alice', 'user-bob'],
        sessionId: 'sess-1',
      });

      expect(result.status).toBe('resolved');
      expect(result.receipt.outcome).toBe('resolved');
      expect(result.receipt.actionId).toBe('action-reaction-once');
      expect(result.semanticEvent).toBeDefined();
      expect(result.semanticEvent?.action).toBe('approve');
      expect(result.semanticEvent?.choice).toBe('once');
      expect(result.semanticEvent?.actorId).toBe('user-alice');
      expect(result.semanticEvent?.sessionId).toBe('sess-1');
    });

    it('resolves alias shortcode white_check_mark via exact match', () => {
      const event: InboundReactionEvent = {
        channelId: 'discord',
        chatId: 'd-chat-2',
        messageId: 'msg-approval-1',
        actorId: 'user-bob',
        emoji: 'white_check_mark',
        event: 'reaction:added',
      };

      const result = service.resolveInboundReaction(event, {
        allowedActorIds: ['user-bob'],
      });

      expect(result.status).toBe('resolved');
      expect(result.semanticEvent?.choice).toBe('once');
    });

    it('handles reject/deny reactions ❌ correctly', () => {
      const event: InboundReactionEvent = {
        channelId: 'telegram',
        chatId: 'chat-100',
        messageId: 'msg-approval-1',
        actorId: 'user-alice',
        emoji: '❌',
        event: 'reaction:added',
      };

      const result = service.resolveInboundReaction(event);

      expect(result.status).toBe('resolved');
      expect(result.semanticEvent?.action).toBe('reject');
      expect(result.semanticEvent?.choice).toBe('deny');
    });
  });

  describe('Unmapped Emojis & Actor Authorization', () => {
    it('records unmatched_reaction receipt for unmapped emojis without error', () => {
      const event: InboundReactionEvent = {
        channelId: 'telegram',
        chatId: 'chat-100',
        messageId: 'msg-approval-1',
        actorId: 'user-alice',
        emoji: '🦄',
        event: 'reaction:added',
      };

      const result = service.resolveInboundReaction(event);

      expect(result.status).toBe('unmatched');
      expect(result.receipt.outcome).toBe('unmatched');
      expect(result.semanticEvent?.metadata?.unmatchedReaction).toBe(true);
    });

    it('denies reactions from actors not present in control allowlist', () => {
      const event: InboundReactionEvent = {
        channelId: 'telegram',
        chatId: 'chat-100',
        messageId: 'msg-approval-1',
        actorId: 'unauthorized-intruder',
        emoji: '✅',
        event: 'reaction:added',
      };

      const result = service.resolveInboundReaction(event, {
        allowedActorIds: ['authorized-admin'],
      });

      expect(result.status).toBe('denied');
      expect(result.receipt.outcome).toBe('denied_unauthorized');
      expect(result.semanticEvent?.metadata?.denied).toBe(true);
      expect(result.semanticEvent?.action).toBe('reject');
    });
  });

  describe('Idempotency and Added-then-Removed Events', () => {
    it('handles reaction:removed as a clean no-op cancellation', () => {
      const event: InboundReactionEvent = {
        channelId: 'telegram',
        chatId: 'chat-100',
        messageId: 'msg-approval-1',
        actorId: 'user-alice',
        emoji: '✅',
        event: 'reaction:removed',
      };

      const result = service.resolveInboundReaction(event);

      expect(result.status).toBe('no_op');
      expect(result.receipt.outcome).toBe('no_op_deduped');
      expect(result.semanticEvent).toBeNull();
    });

    it('deduplicates duplicate reaction:added events from the same actor', () => {
      const event: InboundReactionEvent = {
        channelId: 'telegram',
        chatId: 'chat-100',
        messageId: 'msg-approval-1',
        actorId: 'user-alice',
        emoji: '✅',
        event: 'reaction:added',
      };

      const first = service.resolveInboundReaction(event);
      expect(first.status).toBe('resolved');

      const duplicate = service.resolveInboundReaction(event);
      expect(duplicate.status).toBe('no_op');
      expect(duplicate.receipt.outcome).toBe('no_op_deduped');
      expect(duplicate.semanticEvent).toBeNull();
    });
  });
});
