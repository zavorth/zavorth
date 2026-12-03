# ADR-036: The session journal exposes its health and spend through the existing runtime diagnostics

- Status: Accepted
- Date: 2026-11-14
- Scope: session observability (`SessionEventLogMirror`, `SessionEventJournal`,
  `SessionDiagnosticsPort`, `SessionJournalDiagnosticsAdapter`,
  `ModelRuntimeDiagnosticsService`, `ModelRuntimeDiagnosticsReport`,
  `zavorth doctor model-runtime`)

## Context

The WS2 audit found two honest limitations of the engine:

1. **The mirror was invisible.** `SessionEventLogMirror` could fail to append
   an event (a full disk, a locked database). The failure was logged and
   swallowed: the session record was saved, the operator saw nothing, and the
   journal silently diverged from the record. There was no way to ask "is the
   audit stream in sync?" without reading the logs.
2. **The spend was only in memory.** `SessionTokenMeter` aggregated token
   sums per session in a `Map` and appended a `tokens.recorded` event, but the
   meter itself was process-local: after a restart the aggregated numbers were
   gone, and no surface could show the spend recorded so far.

The engine also had no operator-facing surface of its own. Adding a new
command for this would have created a second diagnostics surface — exactly the
duplication the WS2 audit is trying to remove — next to the existing
`zavorth doctor model-runtime` report, which already renders engine identity,
route, capability evidence, circuit breakers, telemetry, per-surface
connectivity and context pressure.

## Decision

**Session health and recorded spend become part of the existing runtime
diagnostics snapshot. No new command, no new surface.**

1. **A port in the observability domain.** `SessionDiagnosticsPort`
   (`src/domain/observability/diagnostics/SessionDiagnosticsPort.ts`) describes
   the session health: the mirror status (`ok` / `degraded`, tracked sessions,
   last error, last failure, recovered appends) and the spend recorded in the
   journal (sessions, turns, input/output/cache tokens, cost, and the number
   of **unpriced** turns). The port is what the provider-side diagnostics
   service consumes, so the dependency points from diagnostics to a contract,
   not to the session infrastructure.

2. **An adapter over the journal.** `SessionJournalDiagnosticsAdapter`
   implements the port over the mirror (health) and the journal (spend). It
   never throws: a journal that cannot be read reports `spend: null` — the
   spend is *unknown*, never zero.

3. **One journal and one mirror per process.** `getSharedSessionEventJournal()`
   and `getSharedSessionEventLogMirror()` are the process-wide handles. The
   composition root binds the same instances the diagnostics read, so the
   health reported is the health of the mirror that is actually mirroring.

4. **The diagnostics service stays total.** `ModelRuntimeDiagnosticsService`
   takes an optional `sessionDiagnostics` port and publishes
   `snapshot.sessionJournal`. When the port is absent (a runtime with no
   session engine) the field is `null`; when the port fails, the snapshot
   reports a degraded mirror and an unknown spend. The service never throws —
   the same contract it already had for the route and the telemetry.

5. **The report renders through the localization catalogs.** The doctor report
   gained a "Session journal" section with the mirror line and the spend
   line, resolved through `diagnostics.modelRuntime.*` keys (English copy in
   the legacy English catalog; other locales fall back to English through the
   existing localization fallback chain). The `--json` output carries the same
   structured data.

6. **Unpriced is explicit.** A turn recorded without a price counts as
   `unpricedTurns` and the report says so. Before the pricing catalog exists
   (H5), every turn is unpriced: the report shows the token volume and says
   the cost is unknown, instead of showing a zero cost that would read as
   "free".

## Alternatives considered

1. **A new `zavorth doctor sessions` command.** Rejected: a second diagnostics
   surface with its own formatting, its own i18n keys and its own exit code —
   the duplication pattern this convergence is removing. The existing runtime
   doctor already answers "is the runtime healthy?" and the session journal
   is part of the runtime's health.
2. **Expose the mirror and the journal directly to the report.** Rejected:
   the presentation layer would depend on the session infrastructure and the
   snapshot would carry infrastructure types. The port keeps the snapshot
   stable and the dependency inverted.
3. **Log the mirror failure and move on.** Rejected: that is the status quo —
   a silent divergence between the record and its audit trail.
4. **Report a zero spend when the journal is unreadable.** Rejected: zero is a
   fact, "unknown" is not. The report distinguishes them.

## Consequences

Positive: the operator can see, in the existing doctor output, whether the
audit stream is healthy and how much the session history recorded; the spend
survives a restart because it is read from the journal instead of the
process-local meter; a failed mirror write is visible instead of silent.

Negative: the runtime diagnostics snapshot gained a field, so consumers that
snapshot the whole object see a new key. The journal and the mirror are
process-wide singletons: a test that boots the runtime twice must reset them
(`RuntimeCompositionRoot.resetForTests()` does). The spend line reports cost
only when a price was recorded — until the pricing catalog (H5) lands, every
turn is unpriced and the cost reads as unknown.

## Reversal cost

Low. The port is one interface; removing the section from the report and
dropping the `sessionDiagnostics` dependency reverts the change without
touching the journal, the mirror or the token meter.

## Related

- `docs/adr/ADR-035-session-journal-sqlite-storage.md` (the journal storage)
- `docs/adr/ADR-037-session-fork-single-owner.md` (the fork owner)
- `src/domain/observability/diagnostics/SessionDiagnosticsPort.ts`
- `src/domain/execution/infrastructure/sessions/SessionJournalDiagnosticsAdapter.ts`
- `src/presentation/cli/doctor/ModelRuntimeDiagnosticsReport.ts`
