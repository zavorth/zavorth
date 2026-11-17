/**
 * The room's conversation, grouped by turn.
 *
 * The host delivers one message at a time, but it delivers the *result* of
 * that message through separate events: the routing decision, one outcome per
 * member and one row per reply. All of them carry the same `turnId`.
 *
 * A surface that keeps a single "last routing" slot therefore mixes turns:
 * the second message replaces the status of the first, and a late outcome of
 * the first lands next to the second. This module groups the flat event
 * stream back into turns, so each message keeps its own status.
 *
 * It is pure: no store, no DOM, no clock.
 */

/** One line of the room's conversation. */
export interface RoomTurnMessage {
  readonly id: string;
  readonly turnId: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly timestamp: number;
  /** The member session that answered; null for the operator's message. */
  readonly author: string | null;
}

/** The routing decision the host made for a turn. */
export interface RoomTurnRouting {
  readonly turnId: string;
  readonly policy: 'everyone' | 'lead' | 'auto';
  /** The members the host selected. Stable for the whole turn. */
  readonly recipients: readonly string[];
  /** One outcome per member the host already tried. */
  readonly assignments: readonly RoomTurnAssignment[];
  readonly at: string;
}

export interface RoomTurnAssignment {
  readonly sessionId: string;
  readonly ok: boolean;
}

/** One delivery of the operator's message, with everything it produced. */
export interface RoomTurn {
  readonly turnId: string;
  readonly messages: readonly RoomTurnMessage[];
  readonly routing: RoomTurnRouting | null;
  /** The members that produced a reply in this turn. */
  readonly answeredBy: readonly string[];
  /** The members whose delivery failed in this turn. */
  readonly failedBy: readonly string[];
  /** The answers that are still being written in this turn. */
  readonly partials: readonly RoomTurnPartial[];
}

/** An answer the host is still writing. */
export interface RoomTurnPartial {
  readonly turnId: string;
  readonly sessionId: string;
  readonly text: string;
}

/**
 * Groups the room's messages and routing decisions into turns.
 *
 * A turn without a routing decision (the decision event never arrived) still
 * shows its messages: the conversation is the truth, the status is a detail.
 *
 * The answers in progress belong to the turn that is producing them, and they
 * disappear as soon as the full line arrives: a partial is not a second copy
 * of the answer.
 */
export function buildRoomTurns(
  messages: readonly RoomTurnMessage[],
  routing: readonly RoomTurnRouting[],
  partials: readonly RoomTurnPartial[] = [],
): readonly RoomTurn[] {
  const order: string[] = [];
  const messagesByTurn = new Map<string, RoomTurnMessage[]>();
  const routingByTurn = new Map<string, RoomTurnRouting>();

  for (const message of messages) {
    const bucket = messagesByTurn.get(message.turnId);
    if (bucket) {
      bucket.push(message);
    } else {
      messagesByTurn.set(message.turnId, [message]);
      order.push(message.turnId);
    }
  }

  for (const decision of routing) {
    routingByTurn.set(decision.turnId, decision);
    if (!messagesByTurn.has(decision.turnId)) {
      messagesByTurn.set(decision.turnId, []);
      order.push(decision.turnId);
    }
  }

  for (const partial of partials) {
    if (!messagesByTurn.has(partial.turnId)) {
      messagesByTurn.set(partial.turnId, []);
      order.push(partial.turnId);
    }
  }

  return order.map((turnId) => {
    const turnMessages = messagesByTurn.get(turnId) ?? [];
    const decision = routingByTurn.get(turnId) ?? null;
    const answeredBy: string[] = [];
    for (const message of turnMessages) {
      if (message.role === 'assistant' && message.author && !answeredBy.includes(message.author)) {
        answeredBy.push(message.author);
      }
    }
    const failedBy = (decision?.assignments ?? [])
      .filter((assignment) => !assignment.ok)
      .map((assignment) => assignment.sessionId);
    const turnPartials = partials.filter(
      (partial) =>
        partial.turnId === turnId &&
        partial.text.trim().length > 0 &&
        !answeredBy.includes(partial.sessionId),
    );

    return {
      turnId,
      messages: turnMessages,
      routing: decision,
      answeredBy,
      failedBy,
      partials: turnPartials,
    };
  });
}
