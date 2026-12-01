import type { MentionCandidate } from '@/core/session/mentions';
import type { RoomMember } from './roomMembers';

/**
 * The mentions a room accepts.
 *
 * The host matches a mention against the member's session id, exactly: the
 * room's routing rule knows session ids and nothing else. So the room's
 * mention candidates are the room's *members* — not the agents of the whole
 * installation — and the handle the composer inserts is the session id the
 * host understands.
 *
 * The consequence is visible on purpose: a mention in a room carries a
 * session id. The name next to it in the autocomplete is the name a person
 * reads; the handle is what the host routes by.
 */
export function buildRoomMentionCandidates(
  members: readonly RoomMember[],
  memberName?: (sessionId: string) => string,
): MentionCandidate[] {
  const resolveName = memberName ?? ((sessionId: string) => sessionId);
  return members.map((member) => ({
    id: member.sessionId,
    handle: member.sessionId,
    name: member.displayName ?? resolveName(member.sessionId),
    role: member.role ?? '',
  }));
}
