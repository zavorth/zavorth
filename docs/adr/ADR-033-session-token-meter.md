# ADR-033: Session token meter as a passive collector at the context-pressure seam

- Status: Accepted
- Date: 2026-11-14
- Scope: token metering (`SessionTokenMeter`), canonical/stream execution
  (`LlmRuntimeCanonicalExecution`), runtime deps (`LlmRuntimeServiceDeps`),
  session event stream (`tokens.recorded`)

## Context

`LlmResponse.tokens` (input/output/cacheRead/cacheWrite) flows through every
provider response, but nothing aggregates it per session:
`LlmRuntimeTelemetryService` records attempts without tokens, and
`SessionRecord.tokens` is only updated by whatever path writes it today.
The WS2 goal is a per-session token meter ("medidor de tokens") that makes
spend visible and auditable without touching providers or adapters.

## Alternatives considered

1. **Sum tokens inside each provider adapter.** Rejected: N adapters to edit,
   double counting across the fallback chain, and provider-adjacent code is
   the wrong home for session attribution.
2. **Add tokens to attempt telemetry.** Considered; attempts are per
   provider try, not per turn, and the telemetry buffer is a bounded ring —
   wrong granularity for a session meter. Kept untouched.
3. **Collect at the canonical/stream turn boundary, next to context
   pressure.** Chosen: that seam already resolves sessionId
   (`request.metadata.sessionId`), the route and the final response with
   tokens, for both the canonical and the streaming path.

## Decision

`SessionTokenMeter` is a passive collector: aggregation is raw token sums per
session (turns, input, output, cacheRead, cacheWrite, total, lastTurnAt).
The runtime constructs it by default (in-memory), and the composition root
injects the instance wired to the session event log, so every metered turn
also appends a `tokens.recorded` event (`session.event/v1`). A log failure is
logged and never breaks the execution path; metering failures on invalid
input throw (loud boundary).

Explicitly not in v1: cost estimation (no pricing source in the repo) and
derived cache-hit rates (provider cache accounting differs). Raw sums only.

## Consequences

Positive: one collector, zero provider changes, audit stream for free via
the event log, summaries queryable through `LlmRuntimeService.getTokenMeter()`
and the composition root.

Negative: sessions without `metadata.sessionId` are unattributable (skipped);
meter state is per-process memory (restarts lose aggregates — the audit
stream in the event log is the durable record).

## Reversal cost

Low. The meter is optional in deps, additive in the context type, and its
event kind is versioned with the log format.

## Related

- `docs/adr/ADR-032-append-only-session-event-log.md` (the audit stream)
- `recordLlmContextPressure` (the seam this meter shares)
