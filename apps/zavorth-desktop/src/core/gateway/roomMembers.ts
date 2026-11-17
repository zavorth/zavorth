/**
 * The room's members, resolved into one identity every surface shares.
 *
 * A room member is a *session*: the host routes to session ids, and the
 * catalog stores nothing else. The operator, however, reads a name. Three
 * surfaces used to answer that question differently — the header looked for a
 * bot whose id equalled the session id, the transcript looked for a session
 * title, and the avatar was the same for everybody — so the same member
 * appeared under three identities in one screen.
 *
 * This module is the single answer. It is pure: no store, no DOM, no clock.
 * The name it returns is the one a person can read; when nothing names the
 * member it returns `null`, and the surface decides how to say that in the
 * operator's language.
 */

/** What the gateway knows about one member session. */
export interface RoomMemberSession {
  readonly id: string;
  readonly title?: string | undefined;
  /** The agent the session belongs to, when the gateway knows one. */
  readonly agentId?: string | undefined;
}

/** What the gateway knows about one agent (a persona). */
export interface RoomMemberAgent {
  readonly id: string;
  readonly name?: string | undefined;
  readonly role?: string | undefined;
}

/** One member of a room, with the identity the operator reads. */
export interface RoomMember {
  readonly sessionId: string;
  /** The name to show, or null when nothing names this member. */
  readonly displayName: string | null;
  /** The agent behind the session, when the gateway knows one. */
  readonly agentId: string | null;
  /** What the persona does, when the gateway knows one. */
  readonly role: string | null;
}

export interface RoomMemberSources {
  /** The room's member sessions, in the order the host listed them. */
  readonly memberSessionIds: readonly string[];
  readonly sessions?: readonly RoomMemberSession[] | undefined;
  readonly agents?: readonly RoomMemberAgent[] | undefined;
}

/**
 * Resolves the room's members.
 *
 * The name comes from the persona first — it is the identity the operator
 * chose — and from the session title second. A member nothing names stays
 * unnamed here instead of being invented.
 */
export function resolveRoomMembers(sources: RoomMemberSources): readonly RoomMember[] {
  const sessions = sources.sessions ?? [];
  const agents = sources.agents ?? [];

  return sources.memberSessionIds.map((sessionId) => {
    const session = sessions.find((item) => item.id === sessionId);
    const agentId = session?.agentId?.trim() || null;
    const agent = agentId ? agents.find((item) => item.id === agentId) : undefined;

    const displayName = firstName(agent?.name, session?.title);
    return {
      sessionId,
      displayName,
      agentId,
      role: firstName(agent?.role),
    };
  });
}

/** The first name that carries something. */
function firstName(...candidates: readonly (string | undefined)[]): string | null {
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}
