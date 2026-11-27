/**
 * controlSocketRoom — the `room.send` command: the host decides who answers.
 *
 * The room is an entity with a routing policy; this module is the single path
 * that turns a message into deliveries. The client never fans out on its own
 * anymore: it hands the room and the message to the host and receives the
 * decision back, so every surface routes identically.
 *
 * Two events make the decision auditable:
 * - `room.routed` — the decision itself: policy, recipients and the reason.
 * - `room.assignment` — one per recipient, emitted after the delivery attempt
 *   so it carries the outcome (`ok`/`error`) of that member.
 */
import type { GatewaySessionGroupCatalogService } from '../application/GatewaySessionGroupCatalogService.js';
import {
  GatewayRoomRoutingError,
  GatewayRoomRoutingService,
  type GatewayRoomRoutingDecision,
  type GatewayRoomRoutingPolicy,
} from '../application/GatewayRoomRoutingService.js';

export type GatewayRoomSendErrorCode = 'invalid_params' | 'not_found' | 'request_failed';

export class GatewayRoomSendError extends Error {
  readonly code: GatewayRoomSendErrorCode;

  constructor(code: GatewayRoomSendErrorCode, message: string) {
    super(message);
    this.name = 'GatewayRoomSendError';
    this.code = code;
  }
}

/** The delivery of one message to one member session. */
export type GatewayRoomAssignment = {
  readonly sessionId: string;
  readonly ok: boolean;
  readonly error?: string;
};

export type GatewayRoomRoutingEvaluation = {
  readonly sessionId: string;
  readonly score: number;
  readonly matchedTerms: readonly string[];
  readonly rationale?: string;
};

export type GatewayRoomSendOutcome = {
  readonly groupId: string;
  readonly policy: GatewayRoomRoutingPolicy;
  readonly reason: string;
  readonly recipients: readonly string[];
  readonly assignments: readonly GatewayRoomAssignment[];
  readonly strategy: GatewayRoomRoutingDecision['strategy'];
  readonly evaluations: readonly GatewayRoomRoutingEvaluation[];
};

export type GatewayRoomEventSender = (type: string, payload: unknown) => void;

export async function handleRoomSend(input: {
  params: Record<string, unknown>;
  catalog: GatewaySessionGroupCatalogService;
  processChatSend: (body: Record<string, unknown>) => Promise<Record<string, unknown>>;
  sendEvent?: GatewayRoomEventSender;
  routing?: GatewayRoomRoutingService;
}): Promise<GatewayRoomSendOutcome> {
  const groupId = String(input.params.groupId ?? input.params.id ?? '').trim();
  if (!groupId) {
    throw new GatewayRoomSendError('invalid_params', 'room.send requires groupId.');
  }

  const message = readMessage(input.params);
  if (!message) {
    throw new GatewayRoomSendError('invalid_params', 'room.send requires a message.');
  }

  const group = input.catalog.find(groupId);
  if (!group) {
    throw new GatewayRoomSendError('not_found', `Unknown session group: ${groupId}`);
  }

  const decision = await resolveRouting(group, message, input.routing);
  const evaluations = routingEvaluations(decision);
  const originSessionId = String(input.params.sessionId ?? '').trim() || null;
  const platform = String(input.params.platform ?? '').trim() || 'web';

  input.sendEvent?.('room.routed', {
    groupId,
    policy: decision.policy,
    reason: decision.reason,
    recipients: decision.recipientSessionIds,
    originSessionId,
    strategy: decision.strategy,
    evaluations,
    at: new Date().toISOString(),
  });

  const assignments: GatewayRoomAssignment[] = [];
  for (const sessionId of decision.recipientSessionIds) {
    const assignment = await deliverToMember(input, sessionId, message, platform);
    assignments.push(assignment);
    input.sendEvent?.('room.assignment', {
      groupId,
      sessionId,
      policy: decision.policy,
      reason: decision.reason,
      ok: assignment.ok,
      ...(assignment.error === undefined ? {} : { error: assignment.error }),
      at: new Date().toISOString(),
    });
  }

  return {
    groupId,
    policy: decision.policy,
    reason: decision.reason,
    recipients: decision.recipientSessionIds,
    assignments,
    strategy: decision.strategy,
    evaluations,
  };
}

async function resolveRouting(
  group: Parameters<GatewayRoomRoutingService['resolve']>[0],
  message: string,
  routing = new GatewayRoomRoutingService(),
): Promise<GatewayRoomRoutingDecision> {
  try {
    return await routing.resolve(group, message);
  } catch (error: unknown) {
    if (error instanceof GatewayRoomRoutingError) {
      const code = error.code === 'evaluation_failed' ? 'request_failed' : 'invalid_params';
      throw new GatewayRoomSendError(code, error.message);
    }
    throw error;
  }
}

async function deliverToMember(
  input: {
    params: Record<string, unknown>;
    processChatSend: (body: Record<string, unknown>) => Promise<Record<string, unknown>>;
  },
  sessionId: string,
  message: string,
  platform: string,
): Promise<GatewayRoomAssignment> {
  try {
    await input.processChatSend({
      ...input.params,
      message,
      text: message,
      sessionId,
      platform,
    });
    return { sessionId, ok: true };
  } catch (error: unknown) {
    return {
      sessionId,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function routingEvaluations(
  decision: GatewayRoomRoutingDecision,
): readonly GatewayRoomRoutingEvaluation[] {
  return decision.evaluations.map((evaluation) => ({
    sessionId: evaluation.candidate.sessionId,
    score: evaluation.score,
    matchedTerms: evaluation.matchedTerms,
    ...(evaluation.rationale === undefined ? {} : { rationale: evaluation.rationale }),
  }));
}

function readMessage(params: Record<string, unknown>): string {
  const raw = params.message ?? params.text ?? params.content ?? params.prompt;
  return String(raw ?? '').trim();
}
