# ADR-039: The session journal keeps a materialized checkpoint, and the token meter reads from it

- Status: Accepted
- Date: 2026-11-14
- Scope: session engine state (`SessionEventJournal`, `SessionEventLogMirror`,
  `SessionTokenMeter`, `SessionForkService`)

## Context

H1 moved the session journal to SQLite and H3 gave branching a single owner.
Two honest limitations were still open:

1. **Every state read aggregated the whole history.** `readState(sessionId)`
   ran four aggregations over the session's events (counts, highest turn,
   token sums) to answer "what does the journal already hold?". The mirror
   calls it on **every** session write, and the store calls it on every save:
   a session with n turns paid O(n) per turn, so the session's whole life
   cost O(n²). This was the original A5 finding, in a new shape.
2. **The token meter lived only in memory.** `SessionTokenMeter` aggregated
   per-session token sums in a `Map`. The journal recorded the same turns as
   `tokens.recorded` events, but the meter never read them: after a restart
   the totals were gone, even though the journal still held every number.

The plan called for a "materialized checkpoint (ready state)" so that reading
the state costs O(1) and the meter hydrates from the journal.

## Decision

**The journal keeps a materialized checkpoint next to the event log, written
in the same transaction as the event it describes. With a journal attached,
the journal *is* the token meter.**

1. **A `session_checkpoint` table holds the ready state.** One row per
   session: the tail (`last_seq`, `last_hash`, `last_event_kind`), the
   lineage (`has_forked`, parent, fork point), the session metadata (title,
   directory, model, creation and update times), the transcript counters
   (`message_count`, `highest_turn_index`) and the token totals (turns, input,
   output, cache read, cache write, cost, unpriced turns, last turn time).
   It holds no transcript: the messages stay only in the event log.

2. **The checkpoint is written inside the event's transaction.** `append()`
   reads the checkpoint, applies the event to it and stores it in the same
   immediate transaction that inserts the event row. A crash therefore leaves
   the log and the checkpoint in agreement — there is no window where one
   describes a history the other does not. `forkByPrefix()` builds the
   branch's checkpoint from the copied events in its own transaction, so the
   branch starts with a ready state too.

3. **Applying an event to the state is a pure function.**
   `applyEventToCheckpoint(state, event)` is deterministic, so the checkpoint
   can always be recomputed from the log. `rebuildCheckpoint(sessionId)`
   does exactly that, and `verifyCheckpoint(sessionId)` compares the stored
   checkpoint with the recomputed one and reports the differences — an
   explicit, O(n) self-check.

4. **A missing checkpoint is rebuilt on read.** A journal written before the
   checkpoint existed (or one whose checkpoint was lost) is rebuilt from the
   log once, on the first read that needs it, and then stays up to date.
   `readTokenTotalsBySession()` reconciles the sessions that recorded a turn
   but have no checkpoint, so the totals are never silently incomplete.

5. **The checkpoint is a cache, not a trust anchor.** The event log stays the
   source of truth. Chain integrity is verified where it matters: `append()`
   refuses to extend a journal whose tail does not match its hash, and
   `replay()` verifies the whole chain. `verifyCheckpoint()` proves that the
   cache still describes the log.

6. **The mirror's repair path reads the events, not the cache.**
   `SessionEventLogMirror.reconcile(session)` rebuilds the checkpoint from the
   log before comparing it with the record, so a repair always works from
   the events themselves.

7. **The token meter reads the journal.** `SessionTokenMeter` keeps its
   in-memory accumulator only for the turns whose event could **not** be
   written (the journal refused the append). The totals come from the
   journal's materialized state, so a restarted process still knows what every
   session spent, and `listSummaries()` lists every session that ever
   recorded a turn. Without a journal the meter keeps its old in-memory
   behaviour, which is what a runtime without a session engine sees.

8. **Branching stops replaying the history.** `SessionForkService` used to
   replay the whole branch to project it, and the projection was then thrown
   away (the branch's transcript is the parent's prefix). It now reads the
   materialized state — one row — to prove the branch exists.

## Alternatives considered

1. **Keep aggregating the log on every read.** Rejected: that is the O(n²)
   the phase was meant to remove.
2. **Store the transcript in the checkpoint too.** Rejected: the checkpoint
   would duplicate the journal's payload, and the journal is the source of
   truth for the transcript. The state that is expensive to *recompute* is
   stored; the transcript is read when it is needed.
3. **Treat the checkpoint as a trust anchor (verify only the tail).**
   Rejected: a checkpoint that is trusted instead of verified would hide
   tampering before its own position. The checkpoint here is derived state;
   the chain verification stays the integrity mechanism.
4. **Make the meter hydrate into its map at startup.** Rejected: the map
   would then be a second copy of the truth, and every read would need to
   merge two sources. With the journal attached, there is one source.
5. **Drop the in-memory fallback of the meter.** Rejected: a runtime without
   a session engine (a provider-only harness) still needs to count tokens.

## Consequences

Positive: reading the session state is one indexed row instead of a scan of
the history; saving a session is O(delta) instead of O(n); a restarted
process knows the spend of every session; branching no longer replays the
branch it just wrote.

Negative: the checkpoint is derived state that must be kept in step — the
journal now writes two rows per event instead of one (the event and the
checkpoint), and an out-of-band modification of the log is invisible to the
state until `verifyCheckpoint()` or `reconcile()` looks at the events. The
token meter's summary is now the journal's view: a turn whose event was
refused by the disk is still counted (it is kept in memory) but is not part
of the journal's history.

## Reversal cost

Low. The checkpoint is one table and one pure function; dropping them
restores the aggregating `readState` without touching the event contract,
the mirror or the meter. The meter's journal-backed mode is a constructor
dependency: removing it returns the meter to its in-memory behaviour.

## Related

- `docs/adr/ADR-035-session-journal-sqlite-storage.md` (the journal storage)
- `docs/adr/ADR-036-session-journal-diagnostics.md` (health and spend)
- `docs/adr/ADR-037-session-fork-single-owner.md` (the fork owner)
- `src/domain/execution/infrastructure/sessions/SessionEventJournal.ts`
- `src/domain/execution/infrastructure/sessions/SessionTokenMeter.ts`
