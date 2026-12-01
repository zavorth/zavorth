# ADR: The room keeps its own conversation, and the host re-emits what the member writes

- Status: accepted
- Date: 2026-11-18
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

ADR-033 made the room an entity that routes its own messages. It also left four
gaps that only show up when a room is opened for real:

1. **The room forgot everything.** `room.message` was broadcast and then
   dropped. A surface that opened the room read an empty conversation, even
   though the room had already answered. The member sessions keep their own
   private transcripts, but those are per session: the operator's question and
   the answer it produced are never stored together, so no surface could
   reconstruct the room's conversation.
2. **The room appeared mute while it worked.** The host delivers a room message
   by running the member's turn; the answer only exists when the turn ends. The
   surface had nothing to show in between, so a slow member looked like a dead
   room.
3. **The operator could not see who was in the room, nor change its rules.**
   The policy and the leader existed on the wire (`sessions.groups.update`) but
   the desktop had no surface for them: the policy was a read-only badge and
   the member list did not exist. A room whose policy is `lead` cannot be
   routed without a leader - the host refuses it - and the operator had no way
   to fix that from the room itself.
4. **The surface could lie.** The workspace still rendered
   `MultiAgentTeamChatView`: a hard-coded mock "team chat" with invented
   questions and fake member answers, shown for any group that had not reached
   the gateway. Two pieces of copy were also written in English inside the
   component (`'Active Autonomous Agent'` and three hard-coded suggestions),
   outside the catalogue.

A fifth gap belongs to the same phase and is about the rules of the room:
`lead` without a leader is a combination the host refuses. If the surface
offers the choice anyway and only learns about the refusal from a failed call,
the operator sees an error for a decision the surface could have explained.

## Alternatives considered

1. **Store the room transcript in the session-group catalog (one JSON file).**
   Rejected: the catalog is a single JSON document rewritten on every room
   change. A conversation that grows on every message would rewrite the whole
   catalog on every message, and the catalog's shape (rooms, not lines) has no
   place for a transcript. The two have different lifecycles and different
   growth rates.
2. **Store the room transcript in the members' session ledgers and rebuild the
   room conversation on read.** Rejected: the member ledger knows what a
   session said, not what the room asked it. The operator's message belongs to
   the room, not to the member, and two members answering the same turn cannot
   be told apart without the room's own record.
3. **Reuse the control socket's own transcript of the session it subscribed
   to.** Rejected: the socket subscribes to the *member's* realtime; the room
   message is a broadcast, not a session message. The room needs its own
   record.
4. **Let the client keep the conversation in memory.** Rejected: the browser
   and the desktop would each show a different conversation, and a reload would
   lose it. The host is the only place both surfaces share.
5. **Stream the member's answer to the client by having the client subscribe
   to the member's realtime itself.** Rejected: it would require every surface
   to know which session answers which turn, and to hold a subscription per
   member. The host already knows that (it is doing the delivery), and the
   host already owns the broadcast.
6. **Let the host push the provider's tokens straight to the room.** Rejected:
   the host does not always have provider-native tokens. When the provider does
   not stream, the host publishes its own progressive publication of the final
   text. Both paths converge on the same realtime event, which is what the
   room subscribes to.
7. **Send the rule change and let the host refuse it.** Rejected as the only
   mechanism: the refusal is honest but late. The refusal stays on the wire
   (a hand-edited catalog file can still carry an incoherent room, and the host
   rejects it), but the surface also refuses the impossible combination first
   and says why.
8. **Keep the mock for groups that have not reached the gateway.**
   Rejected: the mock is a fake conversation. The honest surface is a notice:
   this group exists only on this device, the gateway does not route it.

## Decision

1. **The room keeps its own conversation, in the host.**
   `GatewayRoomTranscriptService` appends every `room.message` line to a
   per-room JSON Lines file (`data/runtime/rooms/<groupId>.jsonl`, overridable
   with `ZAVORTH_GATEWAY_ROOM_TRANSCRIPTS_DIR`). JSON Lines was chosen because
   appending a line never rewrites the file, while the catalog of rooms is
   rewritten on every change - the wrong shape for a growing transcript.
   - **Retention**: a room keeps at most 500 lines; the oldest are dropped
     when the limit is reached. The transcript is bounded, not unbounded.
   - **Cleanup**: deleting the room deletes its transcript
     (`sessions.groups.delete`). A transcript that outlives its room is a leak,
     not a history.
   - **Pagination**: `room.history` takes `limit` (default 100, max 500) and
     `before` (the id of a line already read) and answers with the page, the
     `hasMore` flag and the `nextBefore` cursor.
   - The operator's message and every member's reply are stored in the same
     file, under the same `turnId`, so the room's conversation is one ordered
     thing and not a pile of per-session histories.
2. **The host re-emits what the member writes.** During a delivery the host
   subscribes to the member's realtime and republishes each piece of the
   answer as `room.message.delta`, carrying `groupId`, `turnId`, `sessionId`,
   `delta` and `accumulated`. The finished line still arrives as `room.message`
   and stays the authoritative text; the delta is the room showing the answer
   grow, never a second source of truth.
   - Only real text is forwarded: an empty delta is dropped, and the `done`
     phase is not a delta.
   - The subscription is released in a `finally`: the room never leaves a
     listener attached to a member that already answered.
   - The desktop renders the partial outside the `aria-live` region
     (`aria-live="off"`), so a growing answer is not read out loud by the
     screen reader on every token; the final line is announced normally.
3. **The room's rules live in the room's header.** `RoomRuleControls` renders
   the policy and the leader as two selects and the member list as an
   expandable panel, inside the existing room header - no new screen. The
   surface asks the host to change the room (`sessions.groups.update`) and
   renders what the host answered; it never re-routes anything locally.
   - The patch carries only what the operator changed (`roomRuleChange` in
     `roomRules.ts`, a pure module).
   - `lead` without a leader is refused by the surface first: nothing is sent,
     the operator reads why, and the member list opens so the leader can be
     chosen. The host keeps refusing it too, for a room whose file was edited
     by hand.
4. **The surface never fakes a room.**
   - `MultiAgentTeamChatView` is deleted. A group that never reached the
     gateway shows `room.legacy.notRouted`: this group exists only on this
     device, so the gateway does not route it.
   - The two fixed English strings are now catalogue keys
     (`bots.chat.defaultRole`, `bots.chat.suggestion.*`), and the room copy
     lives in the 37 locales of `@zavorth/ui`.
5. **The host is the only writer of the room's conversation.** The desktop
   reads the room with `room.history` and listens to `room.message` and
   `room.message.delta`; it never appends a line of its own.

## Consequences

- Positive: opening a room shows what the room already said; the room shows
  the answer growing while the member works; the operator can change who
  answers and who leads from the room itself; the desktop can no longer show
  a conversation that never happened.
- Negative / honest limitations:
  - **The live proof of the delta was blocked by the environment.** The host
    runs without a configured LLM provider in this environment, so the live
    probe saw the provider failure (`No provider selected`) instead of an
    answer, and no delta was produced live. The wiring is proven by an
    integration test that uses the real `WebRealtimeService`: the host
    publishes `agent.stream.assistant` on the member's realtime, the room
    subscribes to that realtime, and `room.message.delta` carries the piece.
    What is *not* proven live is that a configured provider produces those
    events on this machine.
  - **The transcript is host-local.** It lives on the machine that runs the
    host, in plain JSONL, and it is not replicated between hosts. A surface
    connected to another host sees that host's transcript.
  - **The transcript is capped at 500 lines per room.** A long conversation
    loses its oldest lines; the room does not page its history back in the
    desktop yet - `room.history` paginates, the desktop asks for one page.
  - **Deltas are not persisted.** Only the final line is stored. A surface
    that opens the room later sees the finished answers, not the partials.
  - **The room's rules are the host's.** The surface refuses the incoherent
    combination first, but the host is still the one that decides: if another
    client changes the room, the surface converges on the host's answer on
    the next list refresh.
  - **The `room.send` contract is still not final (M9).** Phase 2 replaces the
    mention heuristic with a content-based decision and an explanation; that
    changes the request and the decision event. A client written against
    Phase 1.5 must not treat the current shape as permanent.
  - **The member list comes from the host's room plus the desktop's
    session/agent catalogue.** A member the gateway knows but the desktop does
    not is shown as an unnamed member, not as an invented name.
- Reversal cost: low to medium. The transcript is an additive service behind
  one method (`room.history`); dropping it makes the room forget again. The
  delta is an additive event; dropping it makes the room mute again. The
  header controls are the only way the desktop changes a room, and they can be
  removed without touching the wire.
