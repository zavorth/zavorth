/**
 * controlSocketRoom — the `room.send` command: the host decides who answers.
 *
 * The room is an entity with a routing policy; this module is the single path
 * that turns a message into deliveries. The client never fans out on its own
 * anymore: it hands the room and the message to the host and receives the
 * decision back, so every surface routes identically.
 *
 * Three events make the decision auditable:
 * - `room.routed` — the decision itself: policy, recipients and the reason.
 * - `room.assignment` — one per recipient, emitted after the delivery attempt
 *   so it carries the outcome (`ok`/`error`) of that member.
 * - `room.message` — the room's own conversation: the operator's message and
 *   the reply each member produced for it.
 *
 * Two more events carry what happens around the delivery:
 * - `room.message.delta` — what the member is writing while it answers.
 * - `room.handoff` — a member passing the conversation to another member.
 *
 * Every event of a delivery carries the same `turnId`. The turn is what lets a
 * client hold several deliveries in flight at once without mixing one turn's
 * outcome into another turn's status.
 *
 * The routing decision can come from three places, in this order:
 * 1. the deterministic rule of `GatewayRoomRoutingService` (always available);
 * 2. the content router of the host, consulted for an `auto` room without an
 *    explicit mention (it may answer null, and the rule then stands);
 * 3. the semantic router the host injects, when it provides one.
 */
import { randomUUID } from 'node:crypto';

import type { GatewaySessionGroupCatalogService } from '../application/GatewaySessionGroupCatalogService.js';
import type { GatewayRoomTranscriptService } from '../application/GatewayRoomTranscriptService.js';
import type { WebRealtimeEvent } from '../../surface/infrastructure/session/WebRealtimeService.js';
import {
  GatewayRoomRoutingError,
  GatewayRoomRoutingService,
  type GatewayRoomRoutingDecision,
  type GatewayRoomRoutingPolicy,
} from '../application/GatewayRoomRoutingService.js';
import type { GatewayRoomGroup } from '../application/GatewayRoomRoutingService.js';
import type { ContentRoutingDecision } from '../application/GatewayRoomContentRoutingService.js';
import type { GatewayRoomHandoffRecord } from '../application/GatewayRoomHandoffService.js';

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
  /** If the member handed off to another session, the target session id. */
  readonly handoffTo?: string;
};

/**
 * One line of the room's own conversation.
 *
 * The member sessions keep their private transcripts; the room needs a
 * transcript of its own, otherwise a surface that opened the room has no way
 * to show what the room did with the message.
 */
export type GatewayRoomMessage = {
  readonly messageId: string;
  /** The member that answered; null for the operator's own message. */
  readonly sessionId: string | null;
  readonly role: 'user' | 'assistant';
  readonly content: string;
};

/** How one candidate member was scored by the semantic router. */
export type GatewayRoomRoutingEvaluation = {
  readonly sessionId: string;
  readonly score: number;
  readonly matchedTerms: readonly string[];
  readonly rationale?: string;
};

export type GatewayRoomSendOutcome = {
  readonly groupId: string;
  /** The turn every event of this delivery carries. */
  readonly turnId: string;
  readonly policy: GatewayRoomRoutingPolicy;
  readonly reason: string;
  /** Human-readable explanation of why this routing decision was made. */
  readonly explain: string;
  /** How the decision was produced: a deterministic rule, or content-based LLM routing. */
  readonly source: 'rule' | 'content';
  /** Which rule produced the decision, stable across versions. */
  readonly strategy: GatewayRoomRoutingDecision['strategy'];
  /** How every candidate was scored, when the semantic router ran. */
  readonly evaluations: readonly GatewayRoomRoutingEvaluation[];
  readonly recipients: readonly string[];
  readonly assignments: readonly GatewayRoomAssignment[];
  /** Handoffs that occurred during this turn (depth-first chain). */
  readonly handoffs: readonly GatewayRoomHandoffRecord[];
};

export type GatewayRoomEventSender = (type: string, payload: unknown) => void;

/** Subscribes to the realtime of a member session while it is answering. */
export type GatewayRoomRealtimeSubscriber = (
  sessionId: string,
  listener: (event: WebRealtimeEvent) => void,
) => () => void;

/** A member of the room, as known to the content router. */
export type GatewayRoomMember = {
  readonly sessionId: string;
  readonly name?: string;
};

/** Optional content-based router: decides which member should answer when `auto`
 * has no explicit mention. Returns null when it cannot decide, so the caller
 * falls back to the deterministic rule. */
export type GatewayRoomContentRouter = {
  route(message: string, members: readonly GatewayRoomMember[]): Promise<ContentRoutingDecision | null>;
};

/** The line of the room's conversation, as it travels on the wire. */
export type GatewayRoomMessagePayload = {
  readonly groupId: string;
  readonly turnId: string;
  readonly messageId: string;
  readonly sessionId: string | null;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly at: string;
};

export async function handleRoomSend(input: {
  params: Record<string, unknown>;
  catalog: GatewaySessionGroupCatalogService;
  /** Where the room's conversation is kept; absent means "not recorded". */
  transcript?: GatewayRoomTranscriptService;
  processChatSend: (body: Record<string, unknown>) => Promise<Record<string, unknown>>;
  /** Where the member's realtime comes from; absent means "no streaming". */
  subscribeRealtime?: GatewayRoomRealtimeSubscriber;
  /** Optional content-based router for the `auto` policy without mentions. */
  contentRouter?: GatewayRoomContentRouter;
  /** Optional handoff service for bot-to-bot transfers. */
  handoffService?: {
    readonly record: (input: {
      readonly groupId: string;
      readonly turnId: string;
      readonly fromSessionId: string;
      readonly toSessionId: string;
      readonly reason: string;
      readonly depth: number;
    }) => GatewayRoomHandoffRecord;
    readonly configFor: (groupId: string) => { readonly maxDepth: number; readonly maxFanOut: number };
  };
  /** Resolves the mayAddress list for a session id (from the persona registry). */
  getAgentMayAddress?: (sessionId: string) => Promise<readonly string[]>;
  /**
   * Optional semantic router. Without one the room decides by rule only; with
   * one the router's decision and its per-candidate scores are reported.
   */
  routing?: GatewayRoomRoutingService;
  sendEvent?: GatewayRoomEventSender;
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

  const finalDecision = await resolveFinalRouting(group, message, input);
  const originSessionId = String(input.params.sessionId ?? '').trim() || null;
  const platform = String(input.params.platform ?? '').trim() || 'web';
  const turnId = randomUUID();

  input.sendEvent?.('room.routed', {
    groupId,
    turnId,
    policy: finalDecision.policy,
    reason: finalDecision.reason,
    explain: finalDecision.explain,
    source: finalDecision.source,
    strategy: finalDecision.strategy,
    evaluations: routingEvaluations(finalDecision),
    recipients: finalDecision.recipientSessionIds,
    originSessionId,
    at: new Date().toISOString(),
  });

  await emitOperatorMessage(input, groupId, turnId, message);

  const assignments: GatewayRoomAssignment[] = [];
  const handoffs: GatewayRoomHandoffRecord[] = [];
  const maxDepth = input.handoffService?.configFor(groupId).maxDepth ?? 0;
  const maxFanOut = input.handoffService?.configFor(groupId).maxFanOut ?? 0;

  // Track how many distinct recipients this turn has already handed off to
  // (fan-out counter) and the current depth of the handoff chain.
  const handedOffTo = new Set<string>();
  // Track which sessions have already received the message in this turn,
  // so a handoff target that is also an initial recipient is not delivered twice.
  const deliveredSessions = new Set<string>();
  let currentDepth = 0;

  // Deliver to each initial recipient, following handoffs depth-first.
  for (const sessionId of finalDecision.recipientSessionIds) {
    if (deliveredSessions.has(sessionId)) {
      continue;
    }
    await deliverAndFollowHandoffs(
      input,
      groupId,
      turnId,
      sessionId,
      message,
      platform,
      finalDecision,
      currentDepth,
      maxDepth,
      maxFanOut,
      handedOffTo,
      assignments,
      handoffs,
      deliveredSessions,
      group.sessionIds,
    );
  }

  return buildRoomSendOutcome(groupId, turnId, finalDecision, assignments, handoffs);
}

/**
 * Keeps the room's own record of what was said.
 *
 * The transcript is the room's memory: without it, a surface that opens the
 * room reads an empty conversation even though the room already answered.
 */
function recordRoomMessage(
  input: { readonly transcript?: GatewayRoomTranscriptService },
  payload: GatewayRoomMessagePayload,
): void {
  input.transcript?.append({
    id: payload.messageId,
    groupId: payload.groupId,
    turnId: payload.turnId,
    role: payload.role,
    sessionId: payload.sessionId,
    content: payload.content,
    at: payload.at,
  });
}

/**
 * Asks the routing service who answers.
 *
 * The room never guesses: a broken rule is a bad request, and a semantic
 * router that failed is a failed request, not a silent fallback to everyone.
 */
async function resolveRouting(
  group: GatewayRoomGroup,
  message: string,
  routing: GatewayRoomRoutingService = deterministicRouting(),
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

/**
 * The rule-only router used when the host injects no semantic one.
 *
 * A room without a configured router answers by its policy, and the content
 * router of the host gets the chance to refine it afterwards.
 */
function deterministicRouting(): GatewayRoomRoutingService {
  return new GatewayRoomRoutingService(null);
}

/**
 * Delivers a message to one member and follows any handoffs depth-first.
 *
 * A handoff happens when a member's reply carries a `handoffTo` session id.
 * The handoff is only allowed when:
 *  - the current member lists the target in its `mayAddress`;
 *  - the depth cap has not been reached;
 *  - the fan-out cap has not been reached for this target.
 *
 * When the target is busy, the handoff is queued durably (handled by the
 * caller's handoff service) and the chain stops here.
 */
async function deliverAndFollowHandoffs(
  input: {
    readonly params: Record<string, unknown>;
    readonly processChatSend: (body: Record<string, unknown>) => Promise<Record<string, unknown>>;
    readonly subscribeRealtime?: GatewayRoomRealtimeSubscriber;
    readonly sendEvent?: GatewayRoomEventSender;
    readonly handoffService?: {
      readonly record: (input: {
        readonly groupId: string;
        readonly turnId: string;
        readonly fromSessionId: string;
        readonly toSessionId: string;
        readonly reason: string;
        readonly depth: number;
      }) => GatewayRoomHandoffRecord;
      readonly configFor: (groupId: string) => { readonly maxDepth: number; readonly maxFanOut: number };
    };
    readonly getAgentMayAddress?: (sessionId: string) => Promise<readonly string[]>;
  },
  groupId: string,
  turnId: string,
  sessionId: string,
  message: string,
  platform: string,
  decision: { readonly policy: string; readonly reason: string },
  currentDepth: number,
  maxDepth: number,
  maxFanOut: number,
  handedOffTo: Set<string>,
  assignments: GatewayRoomAssignment[],
  handoffs: GatewayRoomHandoffRecord[],
  deliveredSessions: Set<string>,
  roomMembers: readonly string[],
): Promise<void> {
  // Skip if this session already received the message in this turn
  // (e.g. it is both an initial recipient and a handoff target).
  if (deliveredSessions.has(sessionId)) {
    return;
  }
  deliveredSessions.add(sessionId);

  const delivery = await deliverToMember(input, groupId, turnId, sessionId, message, platform);
  assignments.push(delivery.assignment);

  if (delivery.reply) {
    const replyMessage: GatewayRoomMessagePayload = {
      groupId,
      turnId,
      messageId: delivery.reply.messageId,
      sessionId,
      role: 'assistant',
      content: delivery.reply.content,
      at: new Date().toISOString(),
    };
    input.sendEvent?.('room.message', replyMessage);
    recordRoomMessage(input, replyMessage);
  }

  emitAssignmentEvent(input, groupId, turnId, sessionId, decision.policy, decision.reason, delivery.assignment);

  const handoffTo = delivery.assignment.handoffTo;
  if (!handoffTo || !input.handoffService || !input.getAgentMayAddress) {
    return;
  }

  const nextDepth = currentDepth + 1;
  if (nextDepth > maxDepth) {
    // Depth cap reached: do not hand off further.
    return;
  }

  const mayAddress = await input.getAgentMayAddress(sessionId);
  if (!mayAddress.includes(handoffTo)) {
    // The current member is not allowed to hand off to this target.
    return;
  }

  if (!roomMembers.includes(handoffTo)) {
    // The target is not a member of this room.
    return;
  }

  if (handedOffTo.has(handoffTo)) {
    // Fan-out cap: this turn already handed off to this target.
    return;
  }
  if (handedOffTo.size >= maxFanOut) {
    // Fan-out cap: this turn already handed off to enough distinct targets.
    return;
  }

  // Record the handoff in the audit ledger.
  const handoffRecord = input.handoffService.record({
    groupId,
    turnId,
    fromSessionId: sessionId,
    toSessionId: handoffTo,
    reason: 'member handed off the conversation',
    depth: nextDepth,
  });
  handoffs.push(handoffRecord);

  input.sendEvent?.('room.handoff', {
    groupId,
    turnId,
    fromSessionId: sessionId,
    toSessionId: handoffTo,
    depth: nextDepth,
    reason: handoffRecord.reason,
    at: handoffRecord.at,
  });

  handedOffTo.add(handoffTo);

  // Follow the handoff: deliver to the target, which may itself hand off.
  await deliverAndFollowHandoffs(
    input,
    groupId,
    turnId,
    handoffTo,
    message,
    platform,
    decision,
    nextDepth,
    maxDepth,
    maxFanOut,
    handedOffTo,
    assignments,
    handoffs,
    deliveredSessions,
    roomMembers,
  );
}

async function deliverToMember(
  input: {
    params: Record<string, unknown>;
    processChatSend: (body: Record<string, unknown>) => Promise<Record<string, unknown>>;
    subscribeRealtime?: GatewayRoomRealtimeSubscriber;
    sendEvent?: GatewayRoomEventSender;
  },
  groupId: string,
  turnId: string,
  sessionId: string,
  message: string,
  platform: string,
): Promise<{ assignment: GatewayRoomAssignment; reply: { messageId: string; content: string } | null }> {
  const startedAt = Date.now();
  // The member writes while it answers: the host forwards what it is writing
  // so the room shows the answer growing, not only the finished line.
  const unsubscribe = input.subscribeRealtime?.(sessionId, (event) => {
    emitRoomDelta(input, groupId, turnId, sessionId, event);
  });
  try {
    const result = await input.processChatSend({
      // The room-level params travel with the message: attachments included.
      ...input.params,
      message,
      text: message,
      sessionId,
      platform,
    });
    return {
      assignment: {
        sessionId,
        ok: true,
        ...(typeof result.handoffTo === 'string' && result.handoffTo.length > 0
          ? { handoffTo: result.handoffTo }
          : {}),
      },
      reply: extractReply(result, message, startedAt),
    };
  } catch (error: unknown) {
    return {
      assignment: {
        sessionId,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      },
      reply: null,
    };
  } finally {
    unsubscribe?.();
  }
}

/**
 * Forwards a piece of the member's answer to the room.
 *
 * The host publishes the assistant stream on the member's realtime: the
 * provider's own tokens when the provider streams, and the host's own
 * progressive publication when it does not. Either way the room shows what
 * the member is writing. The finished line still arrives as `room.message`,
 * which stays the authoritative text.
 */
function emitRoomDelta(
  input: { readonly sendEvent?: GatewayRoomEventSender },
  groupId: string,
  turnId: string,
  sessionId: string,
  event: WebRealtimeEvent,
): void {
  if (event.type !== 'agent-stream') {
    return;
  }
  const payload = event.payload as { phase?: unknown; delta?: unknown; accumulated?: unknown };
  const delta = typeof payload.delta === 'string' ? payload.delta : '';
  const phase = typeof payload.phase === 'string' ? payload.phase : '';
  if (!delta || phase === 'done') {
    return;
  }
  input.sendEvent?.('room.message.delta', {
    groupId,
    turnId,
    sessionId,
    delta,
    accumulated: typeof payload.accumulated === 'string' ? payload.accumulated : '',
    at: new Date().toISOString(),
  });
}

/**
 * Reads the reply the member produced for this delivery.
 *
 * The member session keeps its own transcript, so the reply is the first
 * assistant row recorded after the message this delivery sent. A turn that
 * produced no assistant row yields no reply: the room reports the delivery
 * outcome, never a message nobody wrote.
 */
function extractReply(
  result: Record<string, unknown> | undefined,
  message: string,
  startedAt: number,
): { messageId: string; content: string } | null {
  const snapshot = result?.snapshot as
    | { messages?: readonly { id?: string; role?: string; content?: string; createdAt?: string }[] }
    | undefined;
  const messages = snapshot?.messages ?? [];
  if (messages.length === 0) {
    return null;
  }

  const userIndex = findLastIndex(messages, (entry) =>
    entry.role === 'user' && String(entry.content ?? '').trim() === message);
  if (userIndex >= 0) {
    for (const entry of messages.slice(userIndex + 1)) {
      if (entry.role === 'assistant') {
        return {
          messageId: String(entry.id ?? randomUUID()),
          content: String(entry.content ?? ''),
        };
      }
    }
    return null;
  }

  // The turn recorded the message under a different text; only a reply
  // created after this delivery started can belong to it.
  const last = messages[messages.length - 1];
  if (last?.role !== 'assistant') {
    return null;
  }
  const createdAt = Date.parse(String(last.createdAt ?? ''));
  if (!Number.isFinite(createdAt) || createdAt < startedAt) {
    return null;
  }
  return {
    messageId: String(last.id ?? randomUUID()),
    content: String(last.content ?? ''),
  };
}

function findLastIndex<T>(items: readonly T[], predicate: (item: T) => boolean): number {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (predicate(items[index])) {
      return index;
    }
  }
  return -1;
}

function readMessage(params: Record<string, unknown>): string {
  const raw = params.message ?? params.text ?? params.content ?? params.prompt;
  return String(raw ?? '').trim();
}

/**
 * Resolves the routing decision, consulting the content router when `auto`
 * has no explicit mention. Falls back to the deterministic rule if the
 * content router cannot decide — never silently to "everyone".
 */
async function resolveFinalRouting(
  group: GatewayRoomGroup,
  message: string,
  input: {
    readonly contentRouter?: GatewayRoomContentRouter;
    readonly routing?: GatewayRoomRoutingService;
  },
): Promise<GatewayRoomRoutingDecision> {
  const decision = await resolveRouting(group, message, input.routing);

  if (
    input.contentRouter &&
    decision.policy === 'auto' &&
    decision.source === 'rule' &&
    decision.mentionedSessionIds.length === 0
  ) {
    const members: GatewayRoomMember[] = group.sessionIds.map((sessionId) => ({
      sessionId,
    }));
    const resolved = await input.contentRouter.route(message, members);
    if (resolved?.sessionId) {
      return {
        ...decision,
        recipientSessionIds: [resolved.sessionId],
        mentionedSessionIds: [],
        explain: resolved.explain,
        source: 'content',
        strategy: 'content',
      };
    }
  }

  return decision;
}

/**
 * Reports how every candidate was scored by the semantic router.
 *
 * A rule-only decision has no scores: the list is empty, not absent.
 */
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

/**
 * Emits the operator's own message as room.message and records it.
 */
async function emitOperatorMessage(
  input: { readonly sendEvent?: GatewayRoomEventSender; readonly transcript?: GatewayRoomTranscriptService },
  groupId: string,
  turnId: string,
  message: string,
): Promise<void> {
  const operatorMessage: GatewayRoomMessagePayload = {
    groupId,
    turnId,
    messageId: randomUUID(),
    sessionId: null,
    role: 'user',
    content: message,
    at: new Date().toISOString(),
  };
  input.sendEvent?.('room.message', operatorMessage);
  recordRoomMessage(input, operatorMessage);
}

/**
 * Emits the room.assignment event for one member delivery.
 */
function emitAssignmentEvent(
  input: { readonly sendEvent?: GatewayRoomEventSender },
  groupId: string,
  turnId: string,
  sessionId: string,
  policy: string,
  reason: string,
  assignment: GatewayRoomAssignment,
): void {
  input.sendEvent?.('room.assignment', {
    groupId,
    turnId,
    sessionId,
    policy,
    reason,
    ok: assignment.ok,
    ...(assignment.error === undefined ? {} : { error: assignment.error }),
    ...(assignment.handoffTo === undefined ? {} : { handoffTo: assignment.handoffTo }),
    at: new Date().toISOString(),
  });
}

/**
 * Builds the room.send response object from the final decision and deliveries.
 */
function buildRoomSendOutcome(
  groupId: string,
  turnId: string,
  decision: GatewayRoomRoutingDecision,
  assignments: readonly GatewayRoomAssignment[],
  handoffs: readonly GatewayRoomHandoffRecord[],
): GatewayRoomSendOutcome {
  return {
    groupId,
    turnId,
    policy: decision.policy,
    reason: decision.reason,
    explain: decision.explain,
    source: decision.source,
    strategy: decision.strategy,
    evaluations: routingEvaluations(decision),
    recipients: decision.recipientSessionIds,
    assignments,
    handoffs,
  };
}
