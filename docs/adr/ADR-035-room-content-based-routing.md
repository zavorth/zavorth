# ADR: The room routes by content when `auto` has no mention, and explains why

- Status: accepted
- Date: 2026-11-18
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

## Context

ADR-033 made the room an entity that routes its own messages. The `auto`
policy is a deterministic mention heuristic on member session ids:
`@<sessionId>` wins, then the leader, then every member. It is explainable in
one line, but it is not intelligent: it cannot read the message and decide
which member is best suited to answer.

Phase 2 replaces that heuristic with a content-based decision: when the room
policy is `auto` and the message mentions no member explicitly, the host asks
the model which member should answer, and the `room.routed` event and the
`room.send` answer carry an `explain` (why this member was chosen) and a
`source` of `'content'`.

When the model is unavailable or cannot decide, the caller falls back to the
deterministic `auto` rule (leader → everyone). It never silently falls back
to "everyone".

## Alternatives considered

1. **Always route by content, even when there is a mention.**
   Rejected: an explicit `@<sessionId>` is an unambiguous operator instruction.
   Overriding it with the model's choice would surprise the operator and break
   the contract that `@` means exactly that session.

2. **Route by content only when there is no leader either.**
   Rejected: the leader exists precisely so the operator can say "this person
   answers when nobody is mentioned". Skipping the leader for content routing
   would make the leader meaningless under `auto`.

3. **Let the client pick the member based on content.**
   Rejected: every surface would have to implement the same model call, and
   they would diverge. The host is the single place where the decision is made,
   and `room.routed` makes it auditable.

4. **Make content routing mandatory, with no fallback.**
   Rejected: the environment may have no LLM provider configured (this
   environment does not). The room must still answer: the deterministic rule is
   the honest fallback.

5. **Silently fall back to "everyone" when the model cannot decide.**
   Rejected: that is a hidden fan-out the operator did not ask for. A failed
   routing is an error, not a silent broadcast.

## Decision

1. **The `auto` policy is content-aware when there is no mention.**
   When `auto` matches no `@<sessionId>`, the host consults
   `GatewayRoomContentRoutingService`, which asks the model (via
   `ZavorthLlmRuntimeService.synthesize`) which member of the room is best
   suited to answer. The model receives the member list and the message, and
   must answer with exactly one session id or `NONE`.

2. **The decision event carries `explain` and `source`.**
   `room.routed` and the `room.send` answer now include:
   - `explain`: a human-readable sentence in the operator's language saying why
     this member was chosen (or why the rule was used).
   - `source`: `'rule'` for the deterministic policy, `'content'` for the
     model-based choice.

3. **The fallback is honest and deterministic.**
   If the model is unavailable, returns `NONE`, or picks a session id that is
   not a room member, the service returns `null` and the caller falls back to
   the current `auto` rule (leader → everyone). It never silently fans out to
   "everyone".

4. **The LLM is provider-agnostic.**
   `ZavorthLlmRuntimeService.synthesize` is the single adapter. The host does
   not know which provider is behind it; it only asks for a synthesis and reads
   the session id from the answer.

5. **`room.send` keeps its shape, with two new fields.**
   `explain` and `source` are added to the `room.routed` event payload and to
   the `room.send` response. The `reason` field keeps its machine-readable
   value (`policy=auto; fallback=leader`, etc.) for clients that parse it.

## Consequences

- Positive: the room chooses who answers based on what the message says, and
  the operator can read why. The decision is auditable through `room.routed`.
- Negative / honest limitations:
  - **Content routing requires a provider.** This environment does not have one
    configured (`No provider selected`), so the live proof of the model-based
    path is blocked. The wiring is proven by unit tests that inject a mock LLM.
  - **The model can pick the wrong member.** It is a suggestion, not a
    guarantee. The operator can always change the room's policy or leader from
    the room header.
  - **The `room.send` contract grows.** `explain` and `source` are new fields.
    Clients written against Phase 1.5 can ignore them; clients that display them
    must be written against Phase 2.
  - **The model call adds latency to the first `auto` turn without a mention.**
    The host waits for the model before delivering. The deterministic rule
    stays instant when there is a mention.
- Reversal cost: low. Removing the content router makes `auto` behave exactly
  as in Phase 1.5; the two new fields are additive and can be ignored.
