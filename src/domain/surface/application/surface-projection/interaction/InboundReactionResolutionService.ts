/**
 * Inbound Reaction Resolution Service (Aditivo 4).
 *
 * Normalizes inbound channel reaction events ('reaction:added' / 'reaction:removed'),
 * resolves actions data-driven against MessageActionRegistry by exact emoji equality/aliases,
 * enforces actor allowlists, prevents duplicates, handles unmapped reactions cleanly,
 * and outputs standard SemanticInteractionEvent receipts.
 *
 * Strictly typed (Zero any), English-First, and free of regex heuristics.
 */

import * as crypto from 'node:crypto';
import {
  SEMANTIC_INTERACTION_CONTRACT_VERSION,
  type SemanticInteractionEvent,
} from './SemanticInteractionContract.js';
import {
  MessageActionRegistry,
} from '../../surface-response/MessageActionRegistry.js';

export type InboundReactionEventType = 'reaction:added' | 'reaction:removed';

export interface InboundReactionEvent {
  readonly channelId: string;
  readonly chatId: string;
  readonly messageId: string;
  readonly actorId: string;
  readonly emoji: string;
  readonly event: InboundReactionEventType;
  readonly timestamp?: string;
}

export interface InboundReactionResolutionContext {
  readonly controlId?: string;
  readonly allowedActorIds?: readonly string[];
  readonly sessionId?: string | null;
  readonly targetMessageId?: string | null;
  readonly approvalId?: string | null;
}

export interface InboundReactionAuditReceipt {
  readonly version: '2026-06-01.inbound-reaction-receipt-v1';
  readonly receiptId: string;
  readonly timestamp: string;
  readonly channelId: string;
  readonly chatId: string;
  readonly messageId: string;
  readonly actorId: string;
  readonly emoji: string;
  readonly outcome: 'resolved' | 'denied_unauthorized' | 'unmatched' | 'no_op_deduped';
  readonly reason?: string | null;
  readonly actionId?: string | null;
  readonly controlId?: string | null;
}

export interface InboundReactionResolutionResult {
  readonly status: 'resolved' | 'denied' | 'unmatched' | 'no_op';
  readonly semanticEvent: SemanticInteractionEvent | null;
  readonly receipt: InboundReactionAuditReceipt;
}

export class InboundReactionResolutionService {
  private static instance: InboundReactionResolutionService | null = null;

  private readonly registry: MessageActionRegistry;
  // Tracks currently added reactions per actor: `${chatId}:${messageId}:${actorId}` -> Set<emoji>
  private readonly activeActorReactions = new Map<string, Set<string>>();

  constructor(registry: MessageActionRegistry = MessageActionRegistry.getInstance()) {
    this.registry = registry;
  }

  public static getInstance(registry?: MessageActionRegistry): InboundReactionResolutionService {
    if (!InboundReactionResolutionService.instance) {
      InboundReactionResolutionService.instance = new InboundReactionResolutionService(registry);
    }
    return InboundReactionResolutionService.instance;
  }

  public static resetForTests(): void {
    InboundReactionResolutionService.instance = null;
  }

  /**
   * Resolves an inbound reaction event into a SemanticInteractionEvent.
   */
  public resolveInboundReaction(
    event: InboundReactionEvent,
    context?: InboundReactionResolutionContext,
  ): InboundReactionResolutionResult {
    const timestamp = event.timestamp || new Date().toISOString();
    const actorKey = `${event.chatId}:${event.messageId}:${event.actorId}`;
    const cleanEmoji = event.emoji.trim();

    // 1. Idempotency & Added-then-Removed Handling (4.4)
    if (event.event === 'reaction:removed') {
      const active = this.activeActorReactions.get(actorKey);
      if (active) {
        active.delete(cleanEmoji);
      }
      const receipt: InboundReactionAuditReceipt = {
        version: '2026-06-01.inbound-reaction-receipt-v1',
        receiptId: `inbound-${crypto.randomUUID().slice(0, 8)}`,
        timestamp,
        channelId: event.channelId,
        chatId: event.chatId,
        messageId: event.messageId,
        actorId: event.actorId,
        emoji: event.emoji,
        outcome: 'no_op_deduped',
        reason: 'Reaction removed event treated as no-op cancellation.',
      };
      return { status: 'no_op', semanticEvent: null, receipt };
    }

    // Check if duplicate reaction:added from same actor
    let active = this.activeActorReactions.get(actorKey);
    if (!active) {
      active = new Set();
      this.activeActorReactions.set(actorKey, active);
    }
    if (active.has(cleanEmoji)) {
      const receipt: InboundReactionAuditReceipt = {
        version: '2026-06-01.inbound-reaction-receipt-v1',
        receiptId: `inbound-${crypto.randomUUID().slice(0, 8)}`,
        timestamp,
        channelId: event.channelId,
        chatId: event.chatId,
        messageId: event.messageId,
        actorId: event.actorId,
        emoji: event.emoji,
        outcome: 'no_op_deduped',
        reason: 'Duplicate reaction:added from same actor on same message.',
      };
      return { status: 'no_op', semanticEvent: null, receipt };
    }
    active.add(cleanEmoji);

    // 2. Authorization Check (4.3)
    if (context?.allowedActorIds && context.allowedActorIds.length > 0) {
      if (!context.allowedActorIds.includes(event.actorId)) {
        const receipt: InboundReactionAuditReceipt = {
          version: '2026-06-01.inbound-reaction-receipt-v1',
          receiptId: `inbound-${crypto.randomUUID().slice(0, 8)}`,
          timestamp,
          channelId: event.channelId,
          chatId: event.chatId,
          messageId: event.messageId,
          actorId: event.actorId,
          emoji: event.emoji,
          outcome: 'denied_unauthorized',
          reason: `Actor '${event.actorId}' not in control allowlist.`,
        };

        const semanticEvent: SemanticInteractionEvent = {
          version: SEMANTIC_INTERACTION_CONTRACT_VERSION,
          surface: event.channelId,
          kind: 'reaction',
          controlId: context.controlId || 'unauthorized-control',
          optionId: null,
          approvalId: context.approvalId ?? null,
          choice: null,
          action: 'reject',
          raw: event.emoji,
          actorId: event.actorId,
          sessionId: context.sessionId ?? null,
          metadata: {
            denied: true,
            reason: 'unauthorized_actor',
            reaction: event.emoji,
            taskId: context.approvalId ?? null,
          },
        };

        return { status: 'denied', semanticEvent, receipt };
      }
    }

    // 3. Resolve via MessageActionRegistry (4.2)
    const matchedAction = this.registry.findActionByEmoji(event.messageId, cleanEmoji);

    if (!matchedAction) {
      // 4. Unmapped Emoji Handling (4.3)
      const receipt: InboundReactionAuditReceipt = {
        version: '2026-06-01.inbound-reaction-receipt-v1',
        receiptId: `inbound-${crypto.randomUUID().slice(0, 8)}`,
        timestamp,
        channelId: event.channelId,
        chatId: event.chatId,
        messageId: event.messageId,
        actorId: event.actorId,
        emoji: event.emoji,
        outcome: 'unmatched',
        reason: `Emoji '${cleanEmoji}' not mapped to any registered action.`,
      };

      const semanticEvent: SemanticInteractionEvent = {
        version: SEMANTIC_INTERACTION_CONTRACT_VERSION,
        surface: event.channelId,
        kind: 'reaction',
        controlId: context?.controlId || 'unknown-control',
        optionId: null,
        approvalId: context?.approvalId ?? null,
        choice: null,
        action: 'unknown',
        raw: event.emoji,
        actorId: event.actorId,
        sessionId: context?.sessionId ?? null,
        metadata: {
          unmatchedReaction: true,
          reaction: event.emoji,
          taskId: context?.approvalId ?? null,
        },
      };

      return { status: 'unmatched', semanticEvent, receipt };
    }

    // 5. Session Idempotency (4.4)
    const freshExecution = this.registry.recordExecution(
      event.chatId,
      event.messageId,
      event.actorId,
      matchedAction.actionId,
      'reaction',
    );

    if (!freshExecution) {
      const receipt: InboundReactionAuditReceipt = {
        version: '2026-06-01.inbound-reaction-receipt-v1',
        receiptId: `inbound-${crypto.randomUUID().slice(0, 8)}`,
        timestamp,
        channelId: event.channelId,
        chatId: event.chatId,
        messageId: event.messageId,
        actorId: event.actorId,
        emoji: event.emoji,
        outcome: 'no_op_deduped',
        reason: `Action '${matchedAction.actionId}' already executed by actor '${event.actorId}'.`,
        actionId: matchedAction.actionId,
        controlId: matchedAction.controlId,
      };
      return { status: 'no_op', semanticEvent: null, receipt };
    }

    // 6. Build typed SemanticInteractionEvent (4.5)
    const payload = matchedAction.payload as { choice?: string } | undefined;
    const choice = (payload?.choice as import('../../../../../contracts/permission/AgentPermissionContract.js').AgentPermissionChoice) || null;
    const action = choice === 'deny' ? 'reject' : 'approve';

    const receipt: InboundReactionAuditReceipt = {
      version: '2026-06-01.inbound-reaction-receipt-v1',
      receiptId: `inbound-${crypto.randomUUID().slice(0, 8)}`,
      timestamp,
      channelId: event.channelId,
      chatId: event.chatId,
      messageId: event.messageId,
      actorId: event.actorId,
      emoji: event.emoji,
      outcome: 'resolved',
      actionId: matchedAction.actionId,
      controlId: matchedAction.controlId,
    };

    const semanticEvent: SemanticInteractionEvent = {
      version: SEMANTIC_INTERACTION_CONTRACT_VERSION,
      surface: event.channelId,
      kind: 'reaction',
      controlId: matchedAction.controlId,
      optionId: matchedAction.actionId,
      approvalId: context?.approvalId ?? null,
      choice,
      action,
      raw: event.emoji,
      actorId: event.actorId,
      sessionId: context?.sessionId ?? null,
      metadata: {
        reaction: event.emoji,
        actionId: matchedAction.actionId,
        idempotencyKey: matchedAction.idempotencyKey,
        payload: matchedAction.payload,
        taskId: context?.approvalId ?? null,
      },
    };

    return { status: 'resolved', semanticEvent, receipt };
  }
}
