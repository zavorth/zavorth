import {
  MessageRouter,
  MessageRouterError,
  type MessageContentEvaluation,
  type MessageContentEvaluator,
  type MessageRouteCandidate,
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

/** The host-owned room facts required by the shared routing rule. */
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
  readonly strategy: MessageRoutingStrategy;
  readonly evaluations: readonly MessageContentEvaluation[];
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
  readonly #router: MessageRouter;

  constructor(evaluator: MessageContentEvaluator = createDefaultSemanticMessageContentEvaluator()) {
    this.#router = new MessageRouter(evaluator);
  }

  async resolve(group: GatewayRoomGroup, message: string): Promise<GatewayRoomRoutingDecision> {
    try {
      return await this.#router.route({
        roomId: group.id,
        policy: group.routing,
        message,
        candidates: roomCandidates(group),
        leaderSessionId: group.leaderSessionId,
      });
    } catch (error: unknown) {
      if (error instanceof MessageRouterError) {
        throw new GatewayRoomRoutingError(error.code, error.message);
      }
      throw error;
    }
  }
}

function roomCandidates(group: GatewayRoomGroup): readonly MessageRouteCandidate[] {
  const profiles = new Map((group.members ?? []).map((member) => [member.sessionId, member]));
  return group.sessionIds.map((sessionId) => profiles.get(sessionId) ?? { sessionId });
}
