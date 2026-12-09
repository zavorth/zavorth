import {
  isOwnerIdentity,
  isOwnerRole,
} from '../../governance/domain/actors/OwnerAuthority.js';

export type AutoReplyMode = 'always' | 'mentions_only' | 'owner_only' | 'paused';

export interface ChannelAutoReplyRule {
  readonly channelId: string;
  readonly mode: AutoReplyMode;
  readonly allowedOwnerIds?: readonly string[];
  readonly minIntervalMs?: number;
  readonly quietHours?: {
    readonly startHour: number;
    readonly endHour: number;
  };
}

export interface InboundChannelEvent {
  readonly channelId: string;
  readonly conversationId: string;
  readonly senderId: string;
  readonly senderRole?: string;
  readonly isDirectMessage?: boolean;
  readonly mentionsAgent?: boolean;
  readonly text: string;
  readonly timestampMs?: number;
}

export interface AutoReplyDecision {
  readonly allowReply: boolean;
  readonly reason: string;
  readonly isOwner: boolean;
  readonly mode: AutoReplyMode;
}

export type SemanticAutoReplyEvaluator = (
  event: InboundChannelEvent,
  rule: ChannelAutoReplyRule,
) => Promise<{ readonly shouldReply: boolean; readonly reason: string }>;

/**
 * Owner-authority-governed auto-reply policy engine for messaging channels.
 *
 * Delegates owner resolution strictly to `OwnerAuthority.ts`, enforces
 * per-conversation rate limits and quiet hours, and accepts an optional
 * LLM/semantic evaluator instead of hardcoded keyword heuristics.
 */
export class ChannelAutoReplyPolicyService {
  private readonly rules = new Map<string, ChannelAutoReplyRule>();
  private readonly lastReplyByConversation = new Map<string, number>();
  private readonly semanticEvaluator: SemanticAutoReplyEvaluator | null;
  private readonly now: () => number;

  constructor(options?: {
    readonly semanticEvaluator?: SemanticAutoReplyEvaluator | null;
    readonly now?: () => number;
  }) {
    this.semanticEvaluator = options?.semanticEvaluator ?? null;
    this.now = options?.now ?? (() => Date.now());
  }

  public setRule(rule: ChannelAutoReplyRule): void {
    this.rules.set(rule.channelId.trim().toLowerCase(), rule);
  }

  public getRule(channelId: string): ChannelAutoReplyRule {
    return (
      this.rules.get(channelId.trim().toLowerCase()) ?? {
        channelId,
        mode: 'mentions_only',
      }
    );
  }

  public listRules(): readonly ChannelAutoReplyRule[] {
    return [...this.rules.values()];
  }

  public async evaluate(event: InboundChannelEvent): Promise<AutoReplyDecision> {
    const rule = this.getRule(event.channelId);
    const nowMs = event.timestampMs ?? this.now();
    const isOwner =
      isOwnerIdentity(event.senderId, rule.allowedOwnerIds) ||
      isOwnerRole(event.senderRole, 'actor') ||
      isOwnerRole(event.senderRole, 'surface');

    if (rule.mode === 'paused') {
      return { allowReply: false, reason: 'channel-paused', isOwner, mode: rule.mode };
    }

    if (rule.mode === 'owner_only' && !isOwner) {
      return { allowReply: false, reason: 'owner-authority-required', isOwner, mode: rule.mode };
    }

    if (rule.quietHours && !isOwner && this.isWithinQuietHours(nowMs, rule.quietHours)) {
      return { allowReply: false, reason: 'quiet-hours-active', isOwner, mode: rule.mode };
    }

    const minInterval = rule.minIntervalMs ?? 0;
    const convKey = `${event.channelId.trim().toLowerCase()}::${event.conversationId}`;
    const lastRepliedAt = this.lastReplyByConversation.get(convKey);
    if (minInterval > 0 && !isOwner && lastRepliedAt !== undefined && nowMs - lastRepliedAt < minInterval) {
      return { allowReply: false, reason: 'conversation-rate-limited', isOwner, mode: rule.mode };
    }

    if (rule.mode === 'mentions_only' && !event.mentionsAgent && !event.isDirectMessage) {
      if (this.semanticEvaluator) {
        const semantic = await this.semanticEvaluator(event, rule);
        if (!semantic.shouldReply) {
          return { allowReply: false, reason: semantic.reason, isOwner, mode: rule.mode };
        }
      } else {
        return { allowReply: false, reason: 'mention-required', isOwner, mode: rule.mode };
      }
    }

    this.lastReplyByConversation.set(convKey, nowMs);
    return { allowReply: true, reason: 'policy-approved', isOwner, mode: rule.mode };
  }

  private isWithinQuietHours(
    timestampMs: number,
    quiet: { readonly startHour: number; readonly endHour: number },
  ): boolean {
    const hour = new Date(timestampMs).getUTCHours();
    if (quiet.startHour === quiet.endHour) return false;
    if (quiet.startHour < quiet.endHour) {
      return hour >= quiet.startHour && hour < quiet.endHour;
    }
    return hour >= quiet.startHour || hour < quiet.endHour;
  }
}
