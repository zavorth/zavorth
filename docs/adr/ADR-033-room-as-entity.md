# ADR: Rooms are entities that route their own messages

- Status: accepted; amended by ADR-037
- Date: 2026-11-16
- Author: unification phase (branch `feature/unified-surfaces-core-ui`)

> Amendment (2026-11-23): ADR-037 replaces the original deterministic `auto`
> heuristic with host-owned semantic evaluation and makes routing asynchronous.
> The host remains the sole room authority and the client still does not fan out.

## Context

A "room" was a CRUD record and nothing more: `GatewaySessionGroupCatalogService`
held a name, a list of session ids and an optional leader. Nothing in the host
decided who should answer a room message. The desktop fanned the message out
on its own (`Promise.all(members.map(...))` over every member), and no event
recorded where a message went.

That leaves three concrete failures:

1. **The decision lives in the client.** Every surface that talks to a room
   would have to re-implement the same routing rule, and they would drift.
   The browser and the desktop are the same client today, but the host is the
   only place a rule can be shared and enforced.
2. **Nothing is auditable.** When a message went to three bots, there was no
   record of the routing decision, so "why did this bot answer?" had no
   answer.
3. **The room is not an entity.** The host could not answer a question about a
   room's behavior, because the behavior lived outside it.

The reference implementation (hermes-agent `DiscussionRoom`) makes the room
own its routing: a policy (`everyone` / `lead` / `auto`) plus `room.routed`
and `room.assignment` events.

## Alternatives considered

1. **Keep the client fan-out; add a `routing` field for display only.**
   Rejected: the field would describe a policy nobody applies. The rule would
   still be duplicated per client - exactly the divergence this program
   exists to remove.
2. **Overload `chat.send` with a `groupId`.**
   Rejected: `chat.send` answers with one payload for one session. A room
   message answers with a decision plus one outcome per member; the two
   response shapes do not fit the same frame without making the caller
   guess which shape it got.
3. **Let the model route the message from the start.**
   Initially rejected: a model decision could not then be explained in one line
   and costs money on every message. ADR-037 later supersedes this choice for
   `auto` only, with an injected evaluator, strict output validation, explicit
   thresholds, bounded inputs, audit rationales and honest model failures.
4. **A separate `room.send` command plus a pure routing service.**
   Chosen.

## Decision

1. **The room carries its policy.** `GatewaySessionGroupRecord` gains
   `routing: 'everyone' | 'lead' | 'auto'`. The catalog file moves to version
   2; a version 1 file migrates to the explicit `everyone` policy, which is
   exactly what those rooms did before (the client fanned out to every
   member). The migration rewrites the file in place, so the policy is
   explicit from then on.
2. **One routing policy behind an evaluator boundary.** `GatewayRoomRoutingService`
   turns a room plus a message into recipients and an auditable reason. It has
   no delivery or gateway access; after ADR-037, its injected semantic evaluator
   may perform bounded model I/O, so resolution is asynchronous and identical
   input no longer guarantees an identical decision across model versions.
   - `everyone` - every member answers.
   - `lead` - the leader answers alone. A room without a leader is an error,
     not a reason to answer with everyone.
   - `auto` - an eligible explicit mention wins; otherwise a semantic evaluator
     scores eligible candidates. A unique score of at least `0.5` with a `0.1`
     margin selects one recipient. Valid inconclusive scores retain the
     leader/everyone fallback; evaluator failure returns an error instead of a
     lexical or provider fallback.
3. **`room.send` is the only way to write to a room.** The control socket
   resolves the routing, delivers through the existing chat-send path (one
   member at a time), and answers with the decision plus one outcome per
   member. The desktop stopped fanning out: `sendChatMessage` in a room calls
   `room.send`, so the browser and the desktop route identically.
4. **Two events make the decision visible.** `room.routed` carries the
   decision (policy, recipients, reason, origin); `room.assignment` is
   emitted per member after the delivery attempt, so it carries the outcome
   (`ok` / `error`).
5. **Invalid input fails honestly.** An unknown policy is rejected, `lead`
   without a leader is rejected, a leader that is not a member is rejected,
   an unknown room answers `not_found`, and a message-less request answers
   `invalid_params`. Nothing is normalized into a policy nobody asked for.

## Consequences

- Positive: one routing decision per message, recorded on the wire; the
  desktop and the browser behave the same; the client's local fan-out is
  gone; the room is finally an entity the host can reason about.
- Negative / honest limitations:
  - `auto` mentions can target an eligible session id, agent id or normalized
    display name. Unmentioned messages require a configured semantic runtime;
    model latency/cost and possible routing mistakes are now explicit concerns.
    Evaluator unavailability fails the request without delivering to members.
  - The operator still cannot pick the policy in the UI. The desktop model
    carries it and the wire API sets it; the picker also needs a leader
    choice, which belongs to the surface-unification phase.
  - Deliveries are sequential: one slow member delays the others.
  - A failed member delivery does not fail the room - the assignment carries
    `ok: false` and the error.
  - The policy vocabulary is declared twice (host union and wire union). The
    wire contract is types only, by design (ADR-032), so the client does not
    validate it at runtime; the host rejects what it does not know.
- Reversal cost: low to medium for replacing the evaluator behind its port;
  high for restoring client fan-out, which would bring back divergence.
  ADR-037 records provider, transport and persistence replacement costs.
