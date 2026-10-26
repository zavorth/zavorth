# ADR — Companion Mode: Thea is Zavorth in agent mode

- **Status:** Accepted (U0 scope, 2026-10-26)
- **Author:** Zavorth companion lane
- **Supersedes:** the "companion as a layer above Zavorth" framing in earlier planning notes.

## Context

The Always-On Companion (F0–F7) already observes, briefs, and asks. The product goal is a
*mode*: the user deliberately activates an agent posture — "Thea drives" — with autonomy by
default inside a declared envelope, and deactivates it just as deliberately. Today there is
no first-class state for that: no persisted mode, no autonomy policy object, and no way to
attribute spend or actions to the companion.

Hard requirements:

1. **No parallel runtime.** Thea is the same Zavorth: same bus, tools, channels, memory,
   approval lease, ledger. Nothing forks.
2. **Fail-closed.** A missing, corrupt, or unparsable state must never resolve to
   "autonomous".
3. **Irreversible actions always require a human**, in every mode, with no exception and
   no override surface.
4. **Auditable.** Every transition is persisted, timestamped, and emitted on the canonical
   runtime bus.

## Alternatives considered

**A. Boolean env flag (`COMPANION_MODE=1`).** Cheap, but there is no pause, no per-runtime
persistence, no audit trail, no envelope, and changes require a process restart. Rejected:
it cannot express "paused" or "who changed it and why".

**B. Thea as a separate agent/persona instance (parallel profile).** Rejected: it forks
memory, session, and ledger; it recreates the "mini-Zavorth inside Zavorth" the owner
explicitly rejected, and it duplicates exactly what the unification plan collapses.

**C. Mode state machine over the same runtime (chosen).** `off | active | paused`, persisted
per runtime, transitions audited, autonomy decided by a pure resolver over a declarative
envelope. The mode gates **autonomy only** — vigilance and brief cycles keep running in
every state because they are read-only and fail-closed by design.

## Decision

1. **`CompanionModeService`** (domain, `channels/companion`): state machine with typed
   transition errors, atomic JSON persistence (`data/runtime/companion/mode.json`),
   corrupt-state-fails-to-`off`, bus event `agent.companion.mode` after every durable
   transition.
2. **`resolveAutonomy(actionClass, mode, envelope)`** — pure function:

   | Action class | `off` | `paused` | `active` |
   |---|---|---|---|
   | `observe` | auto | auto | auto |
   | `local_write` | ask | ask | envelope |
   | `local_execute` | ask | ask | envelope |
   | `external_comm` | ask | ask | envelope |
   | `monetary` | ask | ask | envelope |
   | `irreversible` | **ask** | **ask** | **ask** — envelope is never consulted |

   The envelope schema can only express the four settable classes; `observe` is auto by
   nature (read-only) and `irreversible`→`ask` is a security invariant hardcoded in the
   resolver.
3. **`COMPANION_NAME = 'Thea'`** lives in exactly one place
   (`CompanionModeContracts.ts`). Renaming later is a one-line change.
4. **Chat surface:** `/companion status|activate|pause|resume|exit`. Activation prints the
   envelope card; the explicit command is the consent. No background activation, ever.
5. **Ledger attribution:** additive `actor`/`mode` columns on `zavorth_telemetry_ledger`
   (pragma-guarded `ALTER TABLE` migration for existing databases), an optional `onRecord`
   port for live spend events, and a `getSpendByActor` projection (the Thea meter is a
   filter of the central ledger, never a second meter).

## Consequences

**Positive:** autonomy gains a name, a scope, a duration, and a single switch; surfaces
observe mode transitions through the canonical bus; spend becomes attributable without a
second accounting system.

**Negative / deferred (honest):**

- The resolver is not yet consulted by the real tool-approval flow; that wiring lands with
  U0.5/U1. Until then activation changes persisted state, bus events, and the policy answer
  any consumer may ask — it does not yet change approval behavior.
- Companion cycles do not yet write attributed turns; stamping arrives with U0.5.
- The desktop tab/chrome and vocabulary renames are desktop-lane scope, built against the
  bus event and command contract defined here.
- The envelope is a code default until chat editing ships (U0.5).

## Reversal cost

Low. Remove the service, one composition registration, and one command descriptor; the
ledger columns are additive (stop writing; columns stay; no data loss). Storage is
injected (path), the bus is a port, and the resolver is pure — swapping JSON for SQLite
later is one adapter.

## Challenge questions (condensed)

- **Simplest case:** fresh runtime, no state file → mode `off`; resolver answers `ask` for
  everything except reads.
- **Extreme case:** corrupt state file → loud error, mode `off`, never last-known-active;
  the file is not silently rewritten.
- **Load:** transitions are rare human actions; atomic writes make 100x scale irrelevant.
- **Disk unavailable:** activation fails loudly; previous durable state is unchanged.
- **Concurrency:** a single registry instance serializes transitions; atomic
  last-write-wins; both transitions are audited via the bus.
- **Heart swap:** storage (injected root), bus (port), envelope (data) — each replaceable
  without touching the resolver.
- **What the user sees:** one slash command, five verbs, one card paragraph. The state
  machine, matrix, and migration stay inside.

## Limitations (mandatory in every status report about U0)

1. `resolveAutonomy` defines policy and renders the activation card; real approval-path
   integration is the next phase.
2. Attribution flows only where `recordTurn` is called; companion-cycle stamping arrives
   with U0.5.
3. Single runtime scope (injected `storageRoot`); multi-profile arrives with the desktop
   lane's profile work.
