/**
 * What the group surface shows, derived from the two ways the host reports a
 * room.
 *
 * A room has its own conversation (`room.message`): the operator's message and
 * the reply each selected member produced. The same reply also reaches the
 * client as a row of the member session that wrote it (`message.complete`), so
 * the two streams describe one event twice.
 *
 * This module is the single answer to "which rows, and who wrote them". It is
 * pure: no store, no DOM, no clock.
 */

/** The little the surface needs to know about a member session. */
export interface GroupMemberSession {
  readonly id: string;
  readonly agentId?: string | undefined;
}

/** The little the surface needs to know about an agent (a persona). */
export interface GroupMemberAgent {
  readonly id: string;
  readonly name?: string | undefined;
  readonly shape?: string | undefined;
  readonly color?: string | undefined;
}

/** One member of a room, with the identity the operator reads. */
export interface GroupMemberIdentity {
  readonly sessionId: string;
  readonly agentId: string | null;
  /** The persona behind the session, or null when the gateway cannot name one. */
  readonly agent: GroupMemberAgent | null;
  /** The name to show, or null when nothing names this member. */
  readonly name: string | null;
  readonly shape: string | undefined;
  readonly color: string | undefined;
}

/**
 * Resolves the room's members into one identity every surface shares.
 *
 * The name comes from the persona: it is the identity the operator chose. A
 * member nothing names keeps `name: null` here instead of being invented, and
 * the surface decides how to say that in the operator's language.
 */
export function resolveGroupMembers(input: {
  readonly memberSessionIds: readonly string[];
  readonly sessions: readonly GroupMemberSession[];
  readonly agents: readonly GroupMemberAgent[];
}): readonly GroupMemberIdentity[] {
  return input.memberSessionIds.map((sessionId) => {
    const agent = resolveGroupAgent(sessionId, input.sessions, input.agents);
    return {
      sessionId,
      agentId: agent?.id ?? null,
      agent,
      name: agent?.name?.trim() || null,
      shape: agent?.shape,
      color: agent?.color,
    };
  });
}

/**
 * Finds the persona behind a session id.
 *
 * An author is normally a member session, so the session names the agent. A
 * payload that already carries an agent id is accepted too, because the host
 * is not consistent about which one it sends.
 */
export function resolveGroupAgent(
  sessionId: string,
  sessions: readonly GroupMemberSession[],
  agents: readonly GroupMemberAgent[],
): GroupMemberAgent | null {
  const session = sessions.find((candidate) => String(candidate.id) === sessionId);
  const agentId = session?.agentId ? String(session.agentId) : null;
  if (agentId) {
    const agent = agents.find((candidate) => candidate.id === agentId);
    if (agent) return agent;
  }
  return agents.find((candidate) => candidate.id === sessionId) ?? null;
}

/** The shape both transcript sources share. */
export interface GroupTranscriptSourceRow {
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system' | 'tool';
  readonly content: string;
  readonly timestamp: number;
  readonly author?: string | null | undefined;
}

export interface GroupTranscriptSplit<R, S> {
  /** The room's own rows, in the order the host delivered them. */
  readonly roomRows: readonly R[];
  /** Rows only the member sessions reported, oldest first. */
  readonly sessionOnlyRows: readonly S[];
}

/**
 * Reconciles the room's conversation with the member sessions' rows.
 *
 * Three cases are collapsed, because they are three descriptions of one fact:
 *
 * - a reply the host already delivered as `room.message` carries the same row
 *   id as the member session's copy, so the copy is dropped;
 * - the operator's message is mirrored into every member session it was routed
 *   to, so a user row authored by a member is not a new message;
 * - the operator's own echo and the room's record of that same message are one
 *   message, so only the first of them is kept.
 *
 * Nothing is invented: a row that neither stream reported does not appear.
 */
export function splitGroupTranscript<
  R extends GroupTranscriptSourceRow,
  S extends GroupTranscriptSourceRow,
>(input: {
  readonly roomRows: readonly R[];
  readonly sessionRows: readonly S[];
}): GroupTranscriptSplit<R, S> {
  const roomRowIds = new Set(input.roomRows.map((row) => row.id));
  const roomUserTexts = new Set(
    input.roomRows
      .filter((row) => row.role === 'user')
      .map((row) => normalizeTranscriptText(row.content)),
  );
  const echoedUserTexts = new Set<string>();
  const sessionOnlyRows: S[] = [];

  for (const row of input.sessionRows) {
    if (row.role !== 'user' && row.role !== 'assistant') continue;
    if (roomRowIds.has(row.id)) continue;

    if (row.role === 'user') {
      if (row.author) continue;
      const text = normalizeTranscriptText(row.content);
      if (roomUserTexts.has(text) || echoedUserTexts.has(text)) continue;
      echoedUserTexts.add(text);
    }

    sessionOnlyRows.push(row);
  }

  sessionOnlyRows.sort((left, right) => left.timestamp - right.timestamp);
  return { roomRows: input.roomRows, sessionOnlyRows };
}

function normalizeTranscriptText(content: string): string {
  return content.trim().replace(/\s+/g, ' ');
}
