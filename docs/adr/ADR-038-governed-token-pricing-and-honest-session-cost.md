# ADR-038: Token pricing has one governed source, and unknown cost stays unknown

- Status: Accepted
- Date: 2026-11-14
- Scope: token pricing (`TokenPricingPort`, model catalog adapter, governed
  pricing subsystem), session cost projection (`SessionTokenMeter`,
  `SessionEventJournal`, `SessionJournalProjection`) and runtime diagnostics

## Context

The session engine recorded token counts but no monetary cost. Cost estimation
was spread across static utilities and direct catalog reads, so the session
meter and other consumers could not agree on the rate used for a turn.

The distinction between a free model and a model whose price is unknown was
also missing. Returning numeric zero for both produced a false claim: the
session appeared free even though its spend had not been priced.

The existing `ModelPricingSubsystem` already owned operator overrides and
persisted them as JSON. It did not expose a single pricing contract, did not
reload a changed file safely, and mutated the catalog by replacing model
metadata.

## Decision

**Token cost is obtained through one domain port. The governed pricing
subsystem owns overrides; the model catalog is the fallback. Unknown prices
remain explicitly unpriced.**

1. **`TokenPricingPort` is the domain boundary.** A quote is either `priced`
   with rates or `unpriced` without rates. There is no `unknown` numeric zero.
   The optional `describe()` method exposes source health to diagnostics.
2. **The composition root binds the pricing source process-wide.** The cost
   estimator and the session meter resolve the same bound port. The default
   adapter reads the model catalog, so provider-only runtimes still work.
3. **`ModelPricingSubsystem` owns governed overrides.** It persists an atomic
   JSON snapshot under a lock, reloads a changed file on demand and keeps the
   last valid snapshot when the new file is malformed. The resulting state is
   `stale`, never silently replaced by partial data.
4. **A catalog update merges pricing.** `setModelCost` changes only the cost
   and an explicitly supplied context limit. Description, capabilities,
   modalities and reasoning metadata remain intact.
5. **A missing rate is `unpriced`.** A catalog entry with zero rates is
   unmetered unless it is an open-weights model. `free` follows the
   open-weights fact; it is not inferred from a missing price.
6. **The journal remains the source of session spend.** A priced turn stores
   `costUsd`; an unpriced turn omits it and increments `unpricedTurns`. The
   materialized session record carries `costStatus` (`complete` or `partial`)
   and the count of unpriced turns, so a partial total is never presented as
   an exact zero.
7. **Existing diagnostics carry pricing health.** `zavorth doctor
   model-runtime` reports the pricing source state through the current
   diagnostic snapshot; no new command or second health surface is created.

## Alternatives considered

1. **Store rates directly in the session engine.** Rejected: the engine would
   own a second rate table and could disagree with the governed subsystem.
2. **Treat a missing rate as zero.** Rejected: this is the false-free bug the
   phase is intended to remove.
3. **Replace the whole catalog model when applying an override.** Rejected:
   pricing changes would erase unrelated model capabilities and metadata.
4. **Reload the override file without preserving the last valid state.**
   Rejected: a malformed edit would turn a temporary operator mistake into a
   silent pricing outage.
5. **Add a separate `zavorth pricing doctor` command.** Rejected: the runtime
   doctor already owns operator-facing source health; a second command would
   duplicate the diagnostic surface.

## Consequences

Positive: the estimator, meter and operator diagnostics agree on the pricing
source; priced and unpriced turns are distinguishable; governed overrides are
reloadable and atomic; catalog metadata survives price changes; session
records expose whether their cost is complete.

Negative: pricing depends on local catalog data and operator-maintained
overrides, so it can become stale until the source is refreshed; the legacy
numeric-only `estimateCost()` API still returns zero for compatibility and
callers that need the distinction must use `calculate()`; the override file
uses a local lock and fails explicitly when another process owns it.

## Reversal cost

Low. `TokenPricingPort` is one interface, and the catalog and governed
subsystem are adapters behind it. Replacing either source changes the
composition-root binding, not the session or estimator contracts. Removing
cost-status fields requires a separate record migration because already
persisted sessions may contain partial totals.

## Related

- `docs/adr/ADR-039-session-journal-checkpoint-and-durable-meter.md`
- `src/domain/governance/pricing/TokenPricingPort.ts`
- `src/domain/governance/infrastructure/self-modification/subsystems/ModelPricingSubsystem.ts`
- `src/domain/execution/infrastructure/sessions/SessionTokenMeter.ts`
