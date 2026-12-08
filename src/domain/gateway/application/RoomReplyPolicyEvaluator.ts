export type PermissionFlag = string;

export interface PermissionOverride {
  readonly targetType: 'user' | 'role' | 'everyone' | 'member' | (string & {});
  readonly targetId: string;
  readonly allow: readonly PermissionFlag[];
  readonly deny: readonly PermissionFlag[];
}

export type PermissionOverrideVerdict = 'allow' | 'deny' | null;

/**
 * Evaluates Discord/Slack-style channel/category permission overrides with deterministic precedence:
 * 1. Explicit user override (`targetType === 'user'`)
 * 2. Role overrides (`targetType === 'role'`, allow wins over deny across multiple roles)
 * 3. Everyone override (`targetType === 'everyone'`)
 */
export function evaluateChannelPermissionOverride(
  overrides: readonly PermissionOverride[],
  userId: string,
  roleIds: readonly string[],
  flag: PermissionFlag,
): PermissionOverrideVerdict {
  if (overrides.length === 0) return null;

  const userOverride = overrides.find(
    (item) => item.targetType === 'user' && item.targetId === userId,
  );
  if (userOverride) {
    if (userOverride.allow.includes(flag)) return 'allow';
    if (userOverride.deny.includes(flag)) return 'deny';
  }

  const roleSet = new Set(roleIds);
  const matchingRoles = overrides.filter(
    (item) => item.targetType === 'role' && roleSet.has(item.targetId),
  );
  if (matchingRoles.some((item) => item.allow.includes(flag))) return 'allow';
  if (matchingRoles.some((item) => item.deny.includes(flag))) return 'deny';

  const everyoneOverride = overrides.find((item) => item.targetType === 'everyone');
  if (everyoneOverride) {
    if (everyoneOverride.allow.includes(flag)) return 'allow';
    if (everyoneOverride.deny.includes(flag)) return 'deny';
  }

  return null;
}

export type RoomReplyAction = 'reply' | 'pass' | 'social_reaction' | 'release_elsewhere';

export interface RoomReplyPolicyInput {
  readonly agentId: string;
  readonly isAgentBusy: boolean;
  readonly isDirectlyMentioned: boolean;
  readonly mentionedAgentIds: readonly string[];
  readonly alreadyAnsweredByPeer: boolean;
  readonly isShortSocialAck: boolean;
  readonly socialEmoji?: string | undefined;
}

export interface RoomReplyPolicyDecision {
  readonly action: RoomReplyAction;
  readonly reason: string;
  readonly reactionEmoji?: string | undefined;
}

/**
 * Pure, provider- and language-agnostic multi-agent room reply policy:
 * - Releases messages addressed to another agent when this agent is busy (`release_elsewhere`).
 * - Converts short acknowledgments into quiet social reactions instead of text spam.
 * - Passes silently when a peer already answered and this agent was not explicitly mentioned.
 */
export function evaluateRoomReplyPolicy(input: RoomReplyPolicyInput): RoomReplyPolicyDecision {
  const addressedToOthersOnly =
    input.mentionedAgentIds.length > 0 && !input.mentionedAgentIds.includes(input.agentId);

  if (input.isAgentBusy && addressedToOthersOnly) {
    return {
      action: 'release_elsewhere',
      reason: 'Message targets another participant while this agent is busy.',
    };
  }

  if (addressedToOthersOnly) {
    return {
      action: 'pass',
      reason: 'Message explicitly addresses another agent.',
    };
  }

  if (input.isShortSocialAck && !input.isDirectlyMentioned) {
    return {
      action: 'social_reaction',
      reason: 'Short social acknowledgment handled via quiet reaction.',
      reactionEmoji: input.socialEmoji ?? '👍',
    };
  }

  if (input.alreadyAnsweredByPeer && !input.isDirectlyMentioned) {
    return {
      action: 'pass',
      reason: 'Peer agent already answered this turn.',
    };
  }

  return {
    action: 'reply',
    reason: input.isDirectlyMentioned ? 'Agent was directly mentioned.' : 'Agent is eligible to reply.',
  };
}
