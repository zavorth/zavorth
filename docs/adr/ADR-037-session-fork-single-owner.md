# ADR-037: Session branching has a single owner (the event journal)

- Status: Accepted
- Date: 2026-11-14
- Scope: session branching (`SessionForkService`, `SessionJournalProjection`,
  `ZavorthSessionEventJournalStore`, `ZavorthSessionForkEngine`,
  `SessionForkRuntime`, `SessionPersistenceService`, `SessionTimelineNavigatorService`,
  `AcpClientBridge`, `UnifiedSlashCommandHandler`, and the gateway fork route)

## Context

The WS2 audit found that branching had no owner:

1. **Two fork paths.** `ZavorthSessionForkEngine` was adopted and exposed by
   the composition root, but nothing called it: the fork the user actually
   triggered was `SessionTimelineNavigatorService.forkFromTurn`, which copied
   the JSON record. The engine was a second, dead implementation.
2. **Two sources of lineage.** The mirror derived a `session.forked` event
   from the record's `parentId`, while the fork engine also wrote one. The
   same branch could therefore be described twice, from two places.
3. **The record was copied, not projected.** The navigator copied the message
   array itself, so the branch's history and the journal's history were two
   independent truths that could drift.

Branching is the operation that creates a session's ancestry, so its owner has
to be the thing that owns the history: the event journal.

## Decision

**The journal decides where the branch is cut and records the lineage. The
session record is the branch's projection.**

1. **`SessionEventJournal.forkByPrefix` is the primitive.** It copies the
   source's `session.created` event and retained `message.appended` events into
   the new session's journal, appends the `session.forked` event, and never
   modifies the source journal. The copied events and lineage are written in
   one transaction; the copied creation event can carry the branch title. The
   branch record is materialized after that transaction.
2. **`SessionForkService` is the owner.** It resolves the parent, synchronizes
   the parent into the journal so the cut is never taken on a partial history,
   forks by prefix, and then materializes the branch JSON record. The CLI,
   ACP, gateway, and fork-engine adapter all delegate to this owner.
3. **`SessionJournalProjection` is the only place that maps a record onto the
   journal and back.** The mirror, the journal-backed store and the fork
   service all use it, so "which events describe this record" is decided once.
   The mirror no longer derives lineage on its own: the projection adopts a
   branch that was created without the journal (legacy records) and the fork
   owner writes the lineage for every new branch.
4. **The fork engine delegates instead of copying.** `ZavorthSessionStoreAdapter.forkByPrefix`
   is a required capability. The engine delegates to the store, and the
   journal-backed store delegates to the process-wide `SessionForkPort`.
   Neither the engine nor an in-memory fallback copies messages or writes
   lineage.
5. **The contract lives next to the record store.** The shared layer owns the
   `SessionForkPort` and its process-wide binding so surfaces can branch
   without depending on a domain implementation. The gateway binds the
   journal-backed owner during Node startup;
   `resolveSessionForkService()` returns the bound owner or creates and binds
   one on demand. `SessionPersistenceService.forkSession()` requires that owner
   and fails closed when it is absent; binding a competing owner is refused.
6. **A branch starts with its own spend.** The copied history keeps its cost
   attributed to the parent session; the branch's cost and token totals start
   at zero, exactly like its journal (the fork copies no `tokens.recorded`
   event). The previous behaviour copied the parent's totals into the branch,
   which double-counted the same spend on both sessions.

## Alternatives considered

1. **Keep the navigator's copy and delete the fork engine.** Rejected: the
   branch would live outside the journal, so the journal could not replay a
   branch's history and the lineage would depend on a record field.
2. **Let the mirror keep deriving lineage from `parentId`.** Rejected: that is
   the second source of lineage. Deriving it from the record is now a
   one-time adoption of records that the journal has never seen.
3. **Make the record store the owner of branching.** Rejected: the record is
   a projection; the journal is the history. A projection cannot be the
   authority for ancestry.

## Consequences

Positive: one fork decision per process; one lineage per branch; the journal
can replay a branch and list its children; the mirror, the store, and the fork
service no longer duplicate the record↔journal mapping; the previously
unwired fork engine is backed by the same journal-owned service without an
independent history-copy or lineage path.

Negative: branching now requires a bound journal-backed owner. A process
without one fails closed. The gateway binds one at startup and returns HTTP
503 with code `session-fork-runtime-unavailable` if it is unavailable. Legacy
record-only branches can still be adopted when mirrored, but normal fork paths
no longer create them.

## Reversal cost

Low. The fork owner is one class behind a shared port; a different owner
(immediate-only branching, remote lineage service) replaces the binding, not
the callers.

## Related

- `docs/adr/ADR-035-session-journal-sqlite-storage.md` (the journal storage)
- `docs/adr/ADR-032-append-only-session-event-log.md` (the event contract)
- `src/domain/execution/infrastructure/sessions/SessionForkService.ts`
- `src/domain/execution/infrastructure/sessions/SessionJournalProjection.ts`
