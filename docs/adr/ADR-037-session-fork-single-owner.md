# ADR-037: Session branching has a single owner (the event journal)

- Status: Accepted
- Date: 2026-11-14
- Scope: session branching (`SessionForkService`, `SessionJournalProjection`,
  `ZavorthSessionEventJournalStore`, `SessionTimelineNavigatorService`,
  `AcpClientBridge`, `UnifiedSlashCommandHandler`, session record store)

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
   source prefix into the new session's journal, writes the `session.forked`
   event and never touches the source. The copy is one transaction, and the
   copied creation event can carry the branch's own title.
2. **`SessionForkService` is the owner.** It resolves the parent, syncs the
   parent into the journal (so the cut is never taken on a partial history),
   forks by prefix and materializes the branch record. Every surface — CLI,
   ACP, the fork engine — goes through it.
3. **`SessionJournalProjection` is the only place that maps a record onto the
   journal and back.** The mirror, the journal-backed store and the fork
   service all use it, so "which events describe this record" is decided once.
   The mirror no longer derives lineage on its own: the projection adopts a
   branch that was created without the journal (legacy records) and the fork
   owner writes the lineage for every new branch.
4. **The fork engine prefers the store's capability.** `ZavorthSessionStoreAdapter`
   gained an optional `forkByPrefix`; when the store owns the history, the
   engine asks it where to cut instead of copying messages itself. A store
   without the capability keeps the generic copy path.
5. **The contract lives next to the record store.** The record store is in the
   shared layer and is consumed by surfaces that never boot the domain runtime
   (the gateway app is protected). `SessionForkRuntime` therefore defines the
   fork port and its process-wide binding in the shared layer; the domain
   binds the journal-backed owner and `resolveSessionForkService()` creates one
   on demand. No surface can fork without lineage, and there is never a second
   implementation running beside it.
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
can replay a branch and list its children; the mirror, the store and the fork
service no longer duplicate the record↔journal mapping; the previously
unwired fork engine became the cross-surface path it was designed to be.

Negative: branching a session now requires the journal, so a process without
the journal runtime keeps the record-level branch (the protected gateway app).
That branch is adopted by the journal — with its lineage — as soon as the
session is mirrored, so the two paths converge instead of competing.

## Reversal cost

Low. The fork owner is one class behind a shared port; a different owner
(immediate-only branching, remote lineage service) replaces the binding, not
the callers.

## Related

- `docs/adr/ADR-035-session-journal-sqlite-storage.md` (the journal storage)
- `docs/adr/ADR-032-append-only-session-event-log.md` (the event contract)
- `src/domain/execution/infrastructure/sessions/SessionForkService.ts`
- `src/domain/execution/infrastructure/sessions/SessionJournalProjection.ts`
