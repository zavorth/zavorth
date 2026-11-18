/**
 * Room routing — the rule that turns a room plus a message into the list of
 * sessions that must answer.
 *
 * The room is an entity with a routing policy; this module is the single
 * place where that policy becomes a decision. It is pure: no I/O, no clock,
 * no Gateway access — the same message and the same room always produce the
 * same recipients and the same reason, so the decision can be audited from
 * the `room.routed` event.
 *
 * `auto` is a deterministic mention heuristic on member session ids
 * (`@<sessionId>`), then the leader, then every member. It is deliberately
 * simple: content-based routing belongs to the next phase, and until then the
 * rule is explainable in one line.
 */
import type { RoomRoutingPolicy } from "../../packages/gateway-protocol/src/schema/rooms.js";
import { RoomRoutingPolicySchema } from "../../packages/gateway-protocol/src/schema/rooms.js";

export type { RoomRoutingPolicy } from "../../packages/gateway-protocol/src/schema/rooms.js";

/**
 * The accepted policies are read from the canonical wire schema, so a new
 * policy cannot exist on the wire without existing here.
 */
export const ROOM_ROUTING_POLICIES: readonly RoomRoutingPolicy[] =
  RoomRoutingPolicySchema.anyOf.map((literal) => literal.const);

/** The room facts the routing rule needs — the catalog record satisfies it. */
export type RoomRoutingTarget = {
  readonly id: string;
  readonly routing: RoomRoutingPolicy;
  readonly sessionIds: readonly string[];
  readonly leaderSessionId: string | null;
};

export type RoomRoutingDecision = {
  readonly policy: RoomRoutingPolicy;
  readonly recipientSessionIds: readonly string[];
  readonly mentionedSessionIds: readonly string[];
  readonly leaderSessionId: string | null;
  readonly reason: string;
};

export type RoomRoutingErrorCode = "invalid_policy" | "no_leader" | "no_recipients";

/** A room that cannot answer honestly fails closed instead of guessing. */
export class RoomRoutingError extends Error {
  readonly code: RoomRoutingErrorCode;

  constructor(code: RoomRoutingErrorCode, message: string) {
    super(message);
    this.name = "RoomRoutingError";
    this.code = code;
  }
}

export function isRoomRoutingPolicy(value: unknown): value is RoomRoutingPolicy {
  return typeof value === "string" && (ROOM_ROUTING_POLICIES as readonly string[]).includes(value);
}

export class RoomRoutingService {
  public resolve(room: RoomRoutingTarget, message: string): RoomRoutingDecision {
    if (!isRoomRoutingPolicy(room.routing)) {
      throw new RoomRoutingError(
        "invalid_policy",
        `Unknown room routing policy: ${String(room.routing)}.`,
      );
    }

    const members = [...room.sessionIds];
    if (room.routing === "lead") {
      return this.resolveLead(room);
    }
    if (room.routing === "auto") {
      return this.resolveAuto(room, members, message);
    }
    return this.resolveEveryone(room, members);
  }

  private resolveEveryone(
    room: RoomRoutingTarget,
    members: readonly string[],
  ): RoomRoutingDecision {
    if (members.length === 0) {
      throw noRecipients(room);
    }
    return {
      policy: "everyone",
      recipientSessionIds: members,
      mentionedSessionIds: [],
      leaderSessionId: room.leaderSessionId,
      reason: "policy=everyone",
    };
  }

  private resolveLead(room: RoomRoutingTarget): RoomRoutingDecision {
    const leader = normalizeSessionId(room.leaderSessionId);
    if (!leader) {
      throw new RoomRoutingError(
        "no_leader",
        `Room "${room.id}" uses the "lead" routing policy but has no leader session.`,
      );
    }
    return {
      policy: "lead",
      recipientSessionIds: [leader],
      mentionedSessionIds: [],
      leaderSessionId: leader,
      reason: "policy=lead",
    };
  }

  private resolveAuto(
    room: RoomRoutingTarget,
    members: readonly string[],
    message: string,
  ): RoomRoutingDecision {
    const leader = normalizeSessionId(room.leaderSessionId);
    const mentioned = findMentionedMemberIds(message, members);
    if (mentioned.length > 0) {
      return {
        policy: "auto",
        recipientSessionIds: mentioned,
        mentionedSessionIds: mentioned,
        leaderSessionId: leader,
        reason: `policy=auto; mention=${mentioned.join(",")}`,
      };
    }
    if (leader) {
      return {
        policy: "auto",
        recipientSessionIds: [leader],
        mentionedSessionIds: [],
        leaderSessionId: leader,
        reason: "policy=auto; fallback=leader",
      };
    }
    if (members.length === 0) {
      throw noRecipients(room);
    }
    return {
      policy: "auto",
      recipientSessionIds: members,
      mentionedSessionIds: [],
      leaderSessionId: null,
      reason: "policy=auto; fallback=everyone",
    };
  }
}

function noRecipients(room: RoomRoutingTarget): RoomRoutingError {
  return new RoomRoutingError(
    "no_recipients",
    `Room "${room.id}" has no member session to receive the message.`,
  );
}

export function normalizeSessionId(value: string | null | undefined): string | null {
  const trimmed = String(value ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeSessionIds(
  values: readonly string[] | null | undefined,
): string[] {
  if (values === null) {
    return [];
  }
  const seen = new Set<string>();
  for (const value of values ?? []) {
    const sessionId = normalizeSessionId(value);
    if (sessionId) {
      seen.add(sessionId);
    }
  }
  return [...seen];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

/**
 * Finds the members explicitly named in the message. A mention matches a
 * member session id exactly: `@session-a` never matches the member
 * `session-alpha`, and a mention of a non-member is ignored.
 */
function findMentionedMemberIds(message: string, members: readonly string[]): string[] {
  const text = String(message ?? "");
  const mentioned: string[] = [];
  for (const memberId of members) {
    const pattern = new RegExp(`@${escapeRegExp(memberId)}(?![A-Za-z0-9_-])`);
    if (pattern.test(text)) {
      mentioned.push(memberId);
    }
  }
  return mentioned;
}