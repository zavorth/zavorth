/**
 * GatewayRoomRoutingService — turns a room plus a message into the sessions
 * that must answer.
 *
 * The deterministic rule handles explicit policies, mentions and fallbacks.
 * The shared message router additionally supports host-owned member profiles
 * and semantic content evaluation. Both paths return the same auditable
 * decision, including an operator-readable explanation and evaluation metadata.
 */
import {
  MessageRouter,
  MessageRouterError,
  type MessageContentEvaluation,
  type MessageContentEvaluator,
  type MessageRouteCandidate,
  type MessageRoutingDecision,
  type MessageRoutingStrategy,
} from '../../../../packages/gateway-client-core/src/MessageRouter.js';
import { createDefaultSemanticMessageContentEvaluator } from './SemanticMessageContentEvaluator.js';

export type GatewayRoomRoutingPolicy = 'everyone' | 'lead' | 'auto';
export type GatewayRoomMember = MessageRouteCandidate;

export const GATEWAY_ROOM_ROUTING_POLICIES: readonly GatewayRoomRoutingPolicy[] = [
  'everyone',
  'lead',
  'auto',
];

/** The host-owned room facts required by the routing rules. */
export type GatewayRoomGroup = {
  readonly id: string;
  readonly routing: GatewayRoomRoutingPolicy;
  readonly sessionIds: readonly string[];
  readonly leaderSessionId: string | null;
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
  readonly strategy: MessageRoutingStrategy;
  readonly evaluations: readonly MessageContentEvaluation[];
  /** Machine-readable reason, stable across versions. */
  readonly reason: string;
};

export type GatewayRoomRoutingErrorCode =
  | 'invalid_policy'
  | 'invalid_candidates'
  | 'no_leader'
  | 'no_recipients'
  | 'evaluation_failed';

export class GatewayRoomRoutingError extends Error {
  readonly code: GatewayRoomRoutingErrorCode;

  constructor(code: GatewayRoomRoutingErrorCode, message: string) {
    super(message);
    this.name = 'GatewayRoomRoutingError';
    this.code = code;
  }
}

export function isGatewayRoomRoutingPolicy(value: unknown): value is GatewayRoomRoutingPolicy {
  return typeof value === 'string' && (GATEWAY_ROOM_ROUTING_POLICIES as readonly string[]).includes(value);
}

/** The only host entry point that turns a room and message into recipients. */
export class GatewayRoomRoutingService {
  readonly #router: MessageRouter | null;

  /**
   * Pass null to use only the deterministic rule. Omitting the evaluator keeps
   * the semantic router as the default for direct service consumers.
   */
  constructor(evaluator: MessageContentEvaluator | null = createDefaultSemanticMessageContentEvaluator()) {
    this.#router = evaluator === null ? null : new MessageRouter(evaluator);
  }

  async resolve(group: GatewayRoomGroup, message: string): Promise<GatewayRoomRoutingDecision> {
    if (!this.#router) {
      return this.resolveDeterministic(group, message);
    }

    try {
      const decision = await this.#router.route({
        roomId: group.id,
        policy: group.routing,
        message,
        candidates: roomCandidates(group),
        leaderSessionId: group.leaderSessionId,
      });
      return {
        ...decision,
        ...explainSharedRoutingDecision(decision),
      };
    } catch (error: unknown) {
      if (error instanceof MessageRouterError) {
        throw new GatewayRoomRoutingError(error.code, error.message);
      }
      throw error;
    }
  }

  private resolveDeterministic(
    group: GatewayRoomGroup,
    message: string,
  ): GatewayRoomRoutingDecision {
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
      strategy: 'everyone',
      evaluations: [],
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
      strategy: 'lead',
      evaluations: [],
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
        strategy: 'mention',
        evaluations: [],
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
        strategy: 'leader',
        evaluations: [],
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
      strategy: 'everyone',
      evaluations: [],
      reason: 'policy=auto; fallback=everyone',
    };
  }
}

function explainSharedRoutingDecision(
  decision: MessageRoutingDecision,
): Pick<GatewayRoomRoutingDecision, 'explain' | 'source'> {
  if (decision.strategy === 'content') {
    const recipient = decision.recipientSessionIds[0] ?? null;
    const evaluation = decision.evaluations.find(
      (entry) => entry.candidate.sessionId === recipient,
    );
    const rationale = evaluation?.rationale?.trim();
    return {
      explain: `Content routing chose @${recipient ?? 'the selected member'} to answer this message${rationale ? ` (${rationale})` : ''}.`,
      source: 'content',
    };
  }

  switch (decision.strategy) {
    case 'everyone':
      return {
        explain: decision.policy === 'everyone'
          ? 'All members of the room answer.'
          : 'No one was mentioned and there is no leader. Everyone answers.',
        source: 'rule',
      };
    case 'lead':
      return { explain: 'Only the leader of the room answers.', source: 'rule' };
    case 'mention':
      return {
        explain: `A member was mentioned: @${decision.mentionedSessionIds.join(', @')}.`,
        source: 'rule',
      };
    case 'leader':
      return { explain: 'No one was mentioned. The leader answers.', source: 'rule' };
  }
}

function roomCandidates(group: GatewayRoomGroup): readonly MessageRouteCandidate[] {
  const profiles = new Map((group.members ?? []).map((member) => [member.sessionId, member]));
  return group.sessionIds.map((sessionId) => profiles.get(sessionId) ?? { sessionId });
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
