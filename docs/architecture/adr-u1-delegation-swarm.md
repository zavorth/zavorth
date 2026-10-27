# ADR — U1: Delegation becomes swarm

- **Status:** Accepted (U1 scope, 2026-10-27)
- **Author:** Delegation/swarm lane
- **Relates to:** the Swarm Scale Plane contract (`SwarmScalePlaneService`), the delegation audit trail (`zavorth_delegate` receipts), the kanban dispatcher (`KanbanSQLiteDispatcherService`).

## Context

Until U1, `zavorth_delegate` faked both execution paths:

1. Foreground `delegate` wrote a `pending` JSON receipt into
   `data/runtime/delegation/<id>.json` and returned — no work ever ran.
2. Background `delegate` / `delegate_batch` produced a `DynamicSwarmPlanner`
   *planning tree* explicitly labeled "no specialist work was executed".

Meanwhile the canonical Swarm Scale Plane (`SwarmScalePlaneService`) already
executes real, governed, ledgered multi-worker missions — but only the
companion conversation coordinator could reach it, and the plane had **no
wall-clock or output budget**: a mission could run and emit without any
caller-defined ceiling, so the tool's `timeout_ms` had nothing real to map to.

Hard requirements for U1:

1. The 7 tool actions, the JSON receipt store, the parent/depth hierarchy, the
   prompt-injection gate, the spawn-binding receipts and the security manifest
   registration must survive unchanged — they are the audit trail.
2. `timeout_ms` must become a real mission TTL (not a stored-but-ignored number).
3. The kanban board must *reflect* plane missions without owning their state.
4. No parallel runtime: the plane is the single execution owner; delegation is
   a client of it.

## Alternatives considered

### (a) Where to enforce budget: in the plane vs. wrapping the execution service

**A. Budget enforced inside `SwarmScalePlaneService` (chosen).** `launch()`
gains two additive, Zod-validated fields: `maxWallClockMs` (mission TTL —
still-queued and in-flight agents fail with the typed
`SwarmMissionBudgetExceededError`, recorded as failed `agent_execution`
steps in the ledger; the run ends `failed`, never silently truncated) and
`maxOutputBytes` (per-agent output cap — an agent over the cap fails the same
typed way). Unset fields preserve today's uncapped behavior exactly; the
`maxSteps` ceiling is untouched.

**B. Wrap `ZavorthLiveSubagentExecutionService.executeTeam` as a custom
`SwarmScaleWorker` and enforce budget in the wrapper.** Rejected for U1: that
service is not DI-able at this composition root yet, so the wrapper could not
be wired without a second registration surface; and a wrapper can only bound
what the plane hands it, while the wall-clock budget must also govern
queueing, batches and the reducer — plane-owned concerns. **Follow-up
(U1.5):** once `ZavorthLiveSubagentExecutionService` is injectable here,
register it as the plane's custom worker so missions execute through the
live subagent engine under the same budgets. Reversal cost of (A): low — the
budget fields are additive launch options; the worker seam
(`runtime.worker`) is untouched.

### (b) Delegation re-route: additive enrichment vs. replacing the receipt store

**A. Additive re-route with receipt enrichment (chosen).** `delegate` /
`delegate_batch` keep writing the exact same receipt JSON, now enriched with
`plane_run_id` and `plane_agent_ids`; a plane-backed receipt also settles
(status/result/error) when its mission settles. `status`/`result` merge live
plane state via `getRun`; `cancel`/`cancel_batch` call `cancelRun` first.
Worker agent ids equal the delegation task ids, so receipt↔worker mapping is
exact and auditable. Foreground delegation awaits its mission with a hard
deadline of `timeout_ms`; on the deadline it reports the live state honestly
and the mission keeps running (retrievable via `result`).

**B. Replace the receipt store with plane snapshots as the only record.**
Rejected: receipts are the delegation audit trail (parent/depth hierarchy,
spawn bindings, batch membership) and they predate the plane; pointing the
audit trail at a mutable execution state file would erase delegation history
when the plane state file rotates. Reversal cost of (A): very low — the
enrichment fields are optional; receipts without them behave exactly as
before.

### (c) Board: polling projection vs. owned state

**A. `SwarmBoardProjector` as a polling read model (chosen).** The plane
keeps ownership; the projector writes only kanban cards. One card per worker
of every active run, `subagent_id` = plane agent id, `metadata.planeRunId`
(+ the run id mirrored into the card description) for reconcile-by-search.
Status → column mapping uses the projector-owned board
`Zavorth Swarm Missions` with columns `todo | in_progress | done | blocked |
cancelled` (queued→todo, running→in_progress, completed→done, failed→blocked,
cancelled→cancelled). `refresh()` is idempotent (reconcile by metadata, move
with a `KanbanCallerContext` reason); `startPolling()` runs an **unref'd
timer that polls only while any run is active and stops itself when the plane
goes idle**. `zavorth_delegate` re-arms the projector after launching a
mission, because no bus events exist for the plane today — polling is the
honest mechanism until they do. **Push-based re-projection is the follow-up**
when the plane grows domain events. Reversal cost: low — the projector is one
new domain file wired at the plugin composition root; deleting it removes the
read model without touching mission execution.

**B. The board service becomes a mission owner (writes run state).**
Rejected: it would fork mission truth between the plane state file and the
kanban SQLite DB — the exact "mini-plane inside the board" the architecture
rejects.

### (d) No-port degradation: documented legacy path vs. fail-closed vs. silent fallback

**A. Documented degradation (chosen).** When no Swarm Scale Plane port can be
resolved (constructor-injected port absent AND the `companion.SwarmScalePlane`
registry token unregistered — e.g. CLI-only boots), `delegate` /
`delegate_batch` keep the legacy planning-only behavior and log **at warn,
every single time the path is taken**. This is the only fallback in the
feature; every other failure mode (run not found, plane read/cancel failure)
is a loud, typed, user-visible error.

**B. Fail-closed (refuse delegation without the plane).** Rejected for U1:
existing suites and CLI-only runtimes legitimately boot without the companion
composition; refusing would break the documented tool contract overnight.
**C. Silent fallback.** Rejected outright — a silent planning-only answer is
indistinguishable from real work, which is precisely the U0 bug U1 fixes.

Reversal cost: the degradation path lives behind one resolver
(`resolveSwarmPort`); removing it is a one-line change plus test updates.

## Decision

1. **Plane (`SwarmScalePlaneService`)** gains `maxWallClockMs` /
   `maxOutputBytes` (Zod-validated, additive, unset = legacy uncapped), the
   typed `SwarmMissionBudgetExceededError` recorded in the steps ledger, and
   `cancelRun(runId)` honored by in-flight drains at the next batch boundary.
2. **Port adapter (`SwarmScalePlanePortAdapter`)** passes the budget fields,
   an explicit worker roster and a caller-chosen `runId` through `launch`,
   and adds `getRun` / `cancelRun` passthroughs.
3. **`ZavorthDelegateTool`** resolves the plane (constructor port → lazy
   `ServiceRegistry` lookup of the `companion.SwarmScalePlane` dynamic token
   → documented degradation), launches real missions (1 worker per task;
   `timeout_ms` = mission TTL), enriches receipts, merges live state into
   `status`/`result`, and cancels through the plane.
4. **`SwarmBoardProjector`** (new, `domain/workspace/kanban/`) projects active
   missions onto the kanban board as a read model, wired at the plugin
   composition root (`bootstrapToolRuntime.Plugins.ts`) with a lazy
   `ServiceRegistry` plane resolver.
5. Token discipline: `registerDynamicToken` is idempotent per name and
   `Symbol.for`-backed, so the domain and the bootstrap files re-declare the
   canonical token names ('companion.SwarmScalePlane',
   'workspace.SwarmBoardProjector') instead of importing composition modules
   across boundaries — the registry's anti-forgery validation still passes
   because the very same token objects are shared.

## Consequences

- A 3-task batch now runs as ONE plane mission with 3 workers; the mission TTL
  is the tool call's `timeout_ms`; the receipt store is richer but
  backward-compatible.
- Plane missions that exceed budget fail honestly (typed error in the ledger
  and on each agent; run status `failed`) — no silent truncation.
- The kanban board reflects live missions while they run and keeps the last
  projection after they settle; card truth is reconcilable by metadata search.
- Follow-ups: U1.5 live-subagent worker seam; plane domain events + push-based
  board re-projection; per-agent effort passthrough from spawn bindings into
  plane worker telemetry.
