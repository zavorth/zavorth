# ADR: One canonical Gateway wire — rooms are taught to it, not bolted beside it

- Status: accepted
- Date: 2026-11-18
- Author: WS2 release audit (branch `feat/ws2-engine-convergence`)
- Supersedes: the two-wire situation described in ADR-028 and ADR-032

## Context

The WS2 engine branch and the canonical target branch both grew a room
feature, and they grew it in two different places:

- The engine branch put rooms on the legacy control socket
  (`src/domain/gateway/zavorth-gateway-control-socket`): `room.send`,
  `leaderSessionId`, the `everyone|lead|auto` routing rule, `room.routed` and
  `room.assignment`.
- The canonical Gateway v4 endpoint (`ws://127.0.0.1:18789/`, ADR-028) had no
  room vocabulary at all. Its `sessions.groups.*` methods are a name/cwd
  catalog, not rooms: no leader, no routing, no delivery.

Meanwhile the desktop renderer and its Electron bridge spoke a local JSON-RPC
dialect that neither endpoint serves, so the WS2 room surface was disconnected
from the real host, and MCP/spend/cost had no served method behind it.

That leaves three concrete failures:

1. **Two wires.** A room message routed on one endpoint could not be audited
   by the other, and every surface had to decide which host it was talking to.
2. **A dead client path.** The desktop's local transport opened a socket
   without the canonical handshake, so nothing it did was provably against the
   real endpoint.
3. **A feature that only existed in a place nothing serves.** Rooms were
   reachable from the legacy socket and unreachable from the canonical one.

## Decision

Teach the canonical v4 Gateway the room feature and make
`@zavorth/gateway-client` the owner of the desktop's transport:

1. **Rooms become canonical protocol vocabulary.** New `rooms.list`,
   `rooms.create`, `rooms.update`, `rooms.delete` and `room.send` methods, plus
   the `room.routed` and `room.assignment` events, all validated by the
   canonical schema/validator package and emitted by its generator. A room
   keeps members, an optional leader and a routing policy as first-class
   fields; an absent leader keeps its value and an explicit `null` clears it.
2. **The host owns the routing decision.** `room.send` resolves recipients on
   the host (`room-routing.ts`, a pure rule) and delivers each one through the
   canonical `chat.send` admission path, so authorization, queueing and usage
   accounting stay in one place instead of growing a second send pipeline.
3. **The catalog is Gateway-owned.** The room catalog is loaded once, served
   from memory, written through on its own writes, and stored versioned in the
   Gateway's own state directory. An unversioned (v1) file answered everyone,
   so migrating it grants the explicit `everyone` policy, preserving the old
   behavior exactly.
4. **The desktop speaks the canonical client.** `@zavorth/gateway-client` owns
   the wire; the desktop's local JSON-RPC adapter is removed rather than kept
   as a second transport, and IPC to the renderer is re-anchored to that
   client with strict payload validation.
5. **Unserved methods fail closed.** Anything the canonical v4 endpoint does
   not serve is reported as unsupported rather than silently emulated. MCP,
   spend and cost methods are a later, explicit lane.

## Consequences

- One wire owner: the desktop, the browser cockpit and the CLI all reach rooms
  through the same v4 endpoint, and every routing decision is auditable from
  `room.routed` regardless of surface.
- The legacy control socket loses its reason to carry rooms. It stays
  available for its remaining responsibilities until each one is ported; it
  does not gain new methods.
- Adding a room method is now a protocol change: schema, validator, descriptor
  (method + scope + family), event registration (name + broadcast scope), and a
  handler in the canonical family. The generator and the descriptor table keep
  those in sync, so a method cannot exist on the wire without them.
- Rooms no longer fan out from any client, so a surface can no longer invent
  its own routing rule.

## Verification

- The room schemas/validators are emitted by the canonical generator and the
  exported predicate set only grows by the twelve room guards, so no existing
  check changed shape (proved in both protocol copies that exist in the tree).
- The routing rule is pure and unit-tested: `everyone`, `lead`, mention-based
  `auto`, the leader fallback, the everyone fallback, and the three fail-closed
  cases (unknown policy, `lead` without a leader, room with no members).
- The catalog is unit-tested for deduplication, the absent/null leader
  distinction, the lead-room invariants, deletion, the v1→v2 migration, and
  durability across a reload.
- The live proof that the endpoint speaks v4 (`challenge` → `connect` →
  `hello-ok` on port 18789) remains the gate for any room client work.