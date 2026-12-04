/**
 * GatewayRoomRoutingService — the rule that turns a room plus a message into
 * the list of sessions that must answer.
 *
 * The room is an entity with a routing policy; this service is the single
 * place where that policy becomes a decision. It is pure: no I/O, no clock, no
 * gateway access — the same message and the same room always produce the same
 * recipients and the same reason, so the decision can be audited from the
 * `room.routed` event.
 *
 * `auto` is a deterministic mention heuristic on member session ids
 * (`@<sessionId>`), then the leader, then every member. When no member is
 * mentioned and the content router is available (Phase 2), the host asks the
 * model which member is best suited; otherwise this rule applies.
 */
export type GatewayRoomRoutingPolicy = 'everyone' | 'lead' | 'auto';

export const GATEWAY_ROOM_ROUTING_POLICIES: readonly GatewayRoomRoutingPolicy[] = [
  'everyone',
  'lead',
  'auto',
];

export type GatewayRoomMember = {
  readonly sessionId: string;
  readonly name?: string;
  readonly role?: string;
  readonly agentId?: string;
};

/** The room facts the routing rule needs — the catalog record satisfies it. */
export type GatewayRoomGroup = {
  readonly id: string;
  readonly routing: GatewayRoomRoutingPolicy;
  readonly sessionIds: readonly string[];
  readonly leaderSessionId: string | null;
  /** Optional profiles used by content-based routing. */
  readonly members?: readonly GatewayRoomMember[];
};

export type GatewayRoomRoutingDecision = {
  readonly policy: GatewayRoomRoutingPolicy;
  readonly recipientSessionIds: readonly string[];
  readonly mentionedSessionIds: readonly string[];
  readonly leaderSessionId: string | null;
  /** Why this decision was made, in words an operator can read. */
  readonly explain: string;
  /** How the decision was produced: a deterministic rule, or content-based LLM routing. */
  readonly source: 'rule' | 'content';
  /** Machine-readable reason, stable across versions. */
  readonly reason: string;
};

export type GatewayRoomRoutingErrorCode = 'invalid_policy' | 'no_leader' | 'no_recipients';

export class GatewayRoomRoutingError extends Error {
  readonly code: GatewayRoomRoutingErrorCode;

  constructor(code: GatewayRoomRoutingErrorCode, message: string) {
    super(message);
    this.name = 'GatewayRoomRoutingError';
    this.code = code;
  }
}

export function isGatewayRoomRoutingPolicy(value: unknown): value is GatewayRoomRoutingPolicy {
  return (
    typeof value === 'string' &&
    (GATEWAY_ROOM_ROUTING_POLICIES as readonly string[]).includes(value)
  );
}

export class GatewayRoomRoutingService {
  /**
   * Resolves who receives the message. Throws {@link GatewayRoomRoutingError}
   * when the room cannot answer honestly (unknown policy, `lead` without a
   * leader, a room with no member) instead of guessing a recipient.
   */
  public resolve(group: GatewayRoomGroup, message: string): GatewayRoomRoutingDecision {
    if (!isGatewayRoomRoutingPolicy(group.routing)) {
      throw new GatewayRoomRoutingError(
        'invalid_policy',
        `Unknown room routing policy: ${String(group.routing)}.`,
      );
    }

    const members = [...group.sessionIds];
    if (group.routing === 'lead') {
      return this.resolveLead(group);
    }
    if (group.routing === 'auto') {
      return this.resolveAuto(group, members, message);
    }
    return this.resolveEveryone(group, members);
  }

  private resolveEveryone(
    group: GatewayRoomGroup,
    members: readonly string[],
  ): GatewayRoomRoutingDecision {
    if (members.length === 0) {
      throw noRecipients(group);
    }
    return {
      policy: 'everyone',
      recipientSessionIds: members,
      mentionedSessionIds: [],
      leaderSessionId: group.leaderSessionId,
      explain: 'All members of the room answer.',
      source: 'rule',
      reason: 'policy=everyone',
    };
  }

  private resolveLead(group: GatewayRoomGroup): GatewayRoomRoutingDecision {
    const leader = normalizeSessionId(group.leaderSessionId);
    if (!leader) {
      throw new GatewayRoomRoutingError(
        'no_leader',
        `Room "${group.id}" uses the "lead" routing policy but has no leader session.`,
      );
    }
    return {
      policy: 'lead',
      recipientSessionIds: [leader],
      mentionedSessionIds: [],
      leaderSessionId: leader,
      explain: 'Only the leader of the room answers.',
      source: 'rule',
      reason: 'policy=lead',
    };
  }

  private resolveAuto(
    group: GatewayRoomGroup,
    members: readonly string[],
    message: string,
  ): GatewayRoomRoutingDecision {
    const leader = normalizeSessionId(group.leaderSessionId);
    const mentioned = findMentionedMemberIds(message, members);
    if (mentioned.length > 0) {
      return {
        policy: 'auto',
        recipientSessionIds: mentioned,
        mentionedSessionIds: mentioned,
        leaderSessionId: leader,
        explain: `A member was mentioned: @${mentioned.join(', @')}.`,
        source: 'rule',
        reason: `policy=auto; mention=${mentioned.join(',')}`,
      };
    }
    if (leader) {
      return {
        policy: 'auto',
        recipientSessionIds: [leader],
        mentionedSessionIds: [],
        leaderSessionId: leader,
        explain: 'No one was mentioned. The leader answers.',
        source: 'rule',
        reason: 'policy=auto; fallback=leader',
      };
    }
    if (members.length === 0) {
      throw noRecipients(group);
    }
    return {
      policy: 'auto',
      recipientSessionIds: members,
      mentionedSessionIds: [],
      leaderSessionId: null,
      explain: 'No one was mentioned and there is no leader. Everyone answers.',
      source: 'rule',
      reason: 'policy=auto; fallback=everyone',
    };
  }
}

function noRecipients(group: GatewayRoomGroup): GatewayRoomRoutingError {
  return new GatewayRoomRoutingError(
    'no_recipients',
    `Room "${group.id}" has no member session to receive the message.`,
  );
}

function normalizeSessionId(value: string | null | undefined): string | null {
  const trimmed = String(value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Finds the members explicitly named in the message. A mention matches a
 * member session id exactly: `@session-a` never matches the member
 * `session-alpha`, and a mention of a non-member is ignored.
 */
function findMentionedMemberIds(message: string, members: readonly string[]): string[] {
  const text = String(message ?? '');
  const mentioned: string[] = [];
  for (const memberId of members) {
    const pattern = new RegExp(`@${escapeRegExp(memberId)}(?![A-Za-z0-9_-])`);
    if (pattern.test(text)) {
      mentioned.push(memberId);
    }
  }
  return mentioned;
}
