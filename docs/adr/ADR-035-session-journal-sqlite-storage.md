# ADR-035: Session journal storage moves to SQLite (WAL), superseding the JSONL adapter

- Status: Accepted (supersedes the storage decision of ADR-032)
- Date: 2026-11-14
- Scope: session event journal (`SessionEventJournal`), mirror
  (`SessionEventLogMirror`), journal-backed fork store
  (`ZavorthSessionEventJournalStore`)

## Context

ADR-032 introduced the session event log as one JSONL file per session, with a
sha256 hash chain, replay and fork-by-prefix. The engine worked, but an audit
of the implementation (WS2 convergence) found three structural limits that the
storage choice created:

1. **One writer per file.** The chain head lived in process memory, so a second
   process appending to the same session would extend a chain whose previous
   hash it could not know. The chain could break silently between processes.
2. **Replay cost.** Replaying meant reading and hashing the whole file, so
   reconstructing a session was O(events) — and the journal-backed store paid
   that cost on every save, making a long session quadratic.
3. **Durability and partial writes.** `appendFileSync` without `fsync` left a
   torn tail after a crash, which the reader could not distinguish from
   tampering.

The repository already owns the pattern that solves all three:
`SqliteEventJournal` (agent-control) is a SQLite database in WAL mode with
cursor replay, and `SessionPersistenceStore` uses the same engine. The WS2
journal was the only durable event path that did not follow it.

## Alternatives considered

1. **Keep JSONL and add a lock file plus fsync.** Rejected: it re-implements
   transactional storage (lock acquisition, stale-lock reclaim, torn-tail
   repair) with more code and more failure modes than the database engine
   already provides in the dependency the repo uses.
2. **Move the journal into the existing `SessionPersistenceStore` database.**
   Rejected: that store models session *state* (transcript tree, fork receipts);
   mixing an append-only event stream into it would couple two different
   lifecycles and risk the state store's migration path.
3. **A dedicated SQLite journal for session events.** Chosen: the same engine
   and the same house pattern, with its own file and schema.

## Decision

The session event journal is stored in SQLite (WAL, `synchronous = NORMAL`,
`busy_timeout`), one table keyed by `(session_id, seq)`:

- **Appends are transactional.** The previous hash is read and the new row is
  inserted inside a single `IMMEDIATE` transaction, so concurrent processes
  serialize on the write lock and the chain cannot fork. A tampered tail is
  refused instead of extended.
- **Replay is incremental.** `replay(sessionId, { sinceSeq })` reads only what
  follows a cursor; the anchor event is verified as well, so a truncated
  journal is reported as broken instead of replaying a partial history.
- **State is materialized.** `readState(sessionId)` answers "how many messages,
  which lineage, which token totals" with aggregate queries, so the mirror
  hydrates without replaying and the store saves without quadratic cost.
- **The event contract is unchanged.** `session.event/v1`, the payload kinds
  and the hash-chain scheme stay exactly as ADR-032 defined them: only the
  adapter behind the service changed, which is what ADR-032 promised would be
  possible.

## Consequences

Positive: multi-process safety, crash-safe writes, incremental replay and
materialized state come from the storage engine instead of hand-rolled code;
the journal follows the repository's established journal pattern; the JSONL
implementation and its single-writer assumption are gone rather than left as a
second path.

Negative: the journal is a database file rather than a line-oriented text file,
so inspecting it by hand needs a SQLite client; a corrupted database is not
recoverable line by line the way a JSONL file was (SQLite's own integrity
checks and WAL recovery cover that instead).

## Reversal cost

Low, and already paid once: the event semantics live in the service, the
storage in the adapter. Another backend (PostgreSQL, an object store) replaces
the adapter; no consumer of `append`/`replay`/`readState` changes.

## Related

- `docs/adr/ADR-032-append-only-session-event-log.md` (event semantics; storage
  decision superseded here)
- `src/domain/agent-control/SqliteEventJournal.ts` (the repository's journal
  pattern this decision follows)
