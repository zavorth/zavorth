# ADR-032: Append-only session event log (additive mirror, not a replacement)

- Status: Accepted
- Date: 2026-11-14
- Scope: session events (`SessionEventLogService`), lifecycle mirroring
  (`SessionEventLogMirror`), fork-by-prefix, WS2 engine upgrade

## Context

Sessions are persisted as one whole-JSON record per session
(`SessionPersistenceService`): every message append rewrites the full file,
forks copy the entire record, and there is no audit trail of *what happened*
in a session over time. The dsh comparison (WS0 census) showed the missing
discipline: an append-only, replayable session log.

The repo already has three session layers — the whole-JSON service, a SQLite
transcript-tree store (`SessionPersistenceStore`), and an unwired fork engine
(`ZavorthSessionForkEngine`) with a clean store port. Replacing any of them
would break consumers and repeat the duplication problem the census flagged.

## Alternatives considered

1. **Migrate everything to the SQLite transcript tree.** Rejected: it models
   state, not events; replay and fork-by-prefix would be shims over UPDATE.
   Also touches a wired store for zero immediate benefit.
2. **Add an events table to the SQLite store.** Considered as a future
   persistence adapter; rejected as the first step because the JSONL format is
   the minimal format that yields append/replay/fork without touching wired
   code, and can be swapped behind the same service interface later.
3. **Whole-record snapshots only (status quo).** Rejected: rewriting full state
   per message is the problem being fixed.

## Decision

Introduce `SessionEventLogService` as an **additive** append-only JSONL log,
one file per session under `<sessions-root>/events/`:

- Events are versioned (`session.event/v1`) and hash-chained (sha256 over the
  canonical envelope including `prevHash`) so replay can detect tampering and
  truncation.
- A mirror (`SessionEventLogMirror`) subscribes to the existing
  `SessionPersistenceService.onLifecycle` hook and diffs message arrays to emit
  `message.appended` — no existing write path is modified.
- Fork-by-prefix copies the prefix of events into a new session log and appends
  a `session.forked` event referencing the parent.
- Corrupt tail or broken chain: replay stops at the first broken line and
  reports `integrity: 'broken'`; appending onto a broken chain is refused.

## Consequences

Positive: sessions become replayable and forkeable with confidence; the token
meter (WS2 Phase C) and PTC steps (Phase D) get a single audit stream; no
existing subsystem changes.

Negative: an extra write per lifecycle change (small, JSONL append); replay is
O(n) with a configurable cap; single-process-per-directory assumption (two
writers to the same file would break the hash chain — detected, not silent).

## Reversal cost

Low. The log has one consumer-facing service with a versioned event format.
Swapping JSONL for SQLite later means writing a different persistence adapter
behind the same interface; consumers keep working.

## Related

- `docs/adr/ADR-008-registration-is-adoption.md` (same anti-duplication stance:
  the mirror adopts the existing lifecycle hook; Phase B adopts the orphaned
  fork engine through its existing port)
- WS0 census report (`Plans/WS0-zavorth-census-REPORT.md`)
